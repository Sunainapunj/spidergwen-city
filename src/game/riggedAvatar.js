import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PoseDriver } from './poseDriver.js';
import { solveRigPose, boneOrder } from './rigPose.js';

const PELVIS = 'spiderGwen_C_pelvis_bindJNT';
const WRIST = 'spiderGwen_R_wrist_bindJNT'; // her right hand
const WRIST_L = 'spiderGwen_L_wrist_bindJNT'; // her left hand: both wrists shoot webs

/**
 * Loads public/models/spidergwen.glb (made by scripts/maya_to_glb.py) and poses its skeleton procedurally with the
 * same PoseDriver as the placeholder. There are NO animation clips in the Maya source, so every pose is code.
 * Rejects (so Game.js keeps the placeholder) if the file is not a converted Spider-Gwen.
 */
export async function loadSpiderGwen(url, playerCfg) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const scene = gltf.scene;

  let rig = null;
  scene.traverse((o) => { if (o.userData && o.userData.gwen) rig = o.userData.gwen; });
  if (!rig) throw new Error(`${url} has no rig description: was it produced by scripts/maya_to_glb.py?`);

  const bones = {};
  scene.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const missing = Object.keys(rig.bones).filter((n) => !bones[n]);
  if (missing.length) throw new Error(`${url}: ${missing.length} rig bones are missing from the scene (first: ${missing[0]})`);

  const skinned = [];
  scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    skinned.push(o);
    o.frustumCulled = false; // bounding boxes of skinned meshes are the bind pose; never cull the posed body
    o.castShadow = true;
    o.receiveShadow = true;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.map) { m.emissiveMap = m.map; m.emissive = new THREE.Color(0xffffff); m.emissiveIntensity = 0.12; } // stay readable at night
    }
  });
  if (!skinned.length) throw new Error(`${url} contains no skinned meshes`);

  const root = new THREE.Group();
  root.name = 'SpiderGwen';
  root.add(scene);

  const order = boneOrder(rig.bones);
  const pelvisY = bones[PELVIS].position.y;
  const driver = new PoseDriver(playerCfg, { legLength: rig.bones[PELVIS].bindPos[1] });
  const wristBone = bones[WRIST];
  const wristBoneL = bones[WRIST_L];
  if (!wristBone || !wristBoneL) throw new Error(`${url}: wrist bones missing (${WRIST} / ${WRIST_L})`);

  return {
    root,
    isPlaceholder: false,
    get stepPhase() { return driver.phase; },
    get stepWeight() { return driver.walkW; },
    get climbPhase() { return driver.cphase; },
    isRig: true,
    clips: ['procedural'],
    update(dt, st) {
      const p = driver.step(dt, st);
      const sol = solveRigPose(rig.bones, { ...p, spineX: p.spineX + p.lean }, { order });
      for (const n of order) {
        const q = sol.local[n];
        bones[n].quaternion.set(q[0], q[1], q[2], q[3]);
      }
      bones[PELVIS].position.y = pelvisY + sol.dy;
    },
    /** World position of her right wrist (where the web leaves from). Call after root's matrices are current. */
    wristWorld(out) { return wristBone.getWorldPosition(out); },
    wristWorldL(out) { return wristBoneL.getWorldPosition(out); },
    dispose() {
      for (const o of skinned) {
        o.geometry.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          for (const k of Object.keys(m)) if (m[k] && m[k].isTexture) m[k].dispose();
          m.dispose();
        }
      }
    },
  };
}
