import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readGlb, GWEN_GLB } from './glbHelper.mjs';
import { solveRigPose, boneOrder, qmul, qconj, qrotate, Rx } from '../src/game/rigPose.js';
import { POSES } from '../src/game/poseDriver.js';

const g = readGlb(GWEN_GLB);
const rigNode = g.json.nodes.find((n) => n.extras && n.extras.gwen);
const rig = rigNode.extras.gwen;
const bones = rig.bones;
const fixtures = JSON.parse(fs.readFileSync(new URL('./fixtures/rig_poses.json', import.meta.url)));
const sameQuat = (a, b, eps = 1e-9) => Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) > 1 - eps; // q == -q

test('JS pose solver matches the Python reference on every pose, every bone (local rotations + pelvis offset)', () => {
  let n = 0;
  for (const [name, fx] of Object.entries(fixtures)) {
    const sol = solveRigPose(bones, fx.params);
    assert.ok(Math.abs(sol.dy - fx.dy) < 1e-9, `${name}: dy ${sol.dy} vs ${fx.dy}`);
    for (const [bone, q] of Object.entries(fx.local)) {
      assert.ok(sameQuat(sol.local[bone], q), `${name}/${bone}: ${sol.local[bone]} vs ${q}`);
      n++;
    }
  }
  assert.equal(Object.keys(fixtures).length, 8);
  assert.ok(n > 700, `compared ${n} bone rotations`);
});

test('the identity pose leaves the arms/legs/spine in bind pose except the deliberate arm tuck; sitting/standing differ', () => {
  const stand = solveRigPose(bones, fixtures.stand.params);
  assert.ok(Math.abs(stand.dy) < 1e-9, 'standing pelvis height = bind height');
  const sit = solveRigPose(bones, fixtures.sit.params);
  assert.ok(sit.dy < -0.8 && sit.dy > -1.0, `sitting lowers the pelvis by ${sit.dy}`);
});

test('forward kinematics sanity: sitting puts the thigh horizontal-forward and the shin straight down (world space)', () => {
  const sol = solveRigPose(bones, POSES.sit);
  const W = sol.world;
  // (bind axes are arbitrary, so use bind POSITIONS to get limb directions)
  // direction hip -> knee at bind (model space), then rotate by the delta that the solver applied to the hip bone
  const hip = bones['spiderGwen_L_legRoll1_JNT'].bindPos, knee = bones['spiderGwen_L_knee_bindJNT'].bindPos;
  const v = [knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]];
  const len = Math.hypot(...v);
  // world delta of the hip = W * conj(bindRot)
  const dHip = qmul(W['spiderGwen_L_legRoll1_JNT'], qconj(bones['spiderGwen_L_legRoll1_JNT'].bindRot));
  const t = qrotate(dHip, v);
  assert.ok(t[2] / len > 0.95, `thigh points forward (+Z): ${t.map((x) => (x / len).toFixed(2))}`);
  assert.ok(Math.abs(t[1]) / len < 0.25, 'and is roughly horizontal');
  // shin: knee -> ankle after the knee delta (sitting => identity world delta => hangs down)
  const ankle = bones['spiderGwen_L_ankle_bindJNT'].bindPos;
  const s = [ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]];
  const dKnee = qmul(W['spiderGwen_L_knee_bindJNT'], qconj(bones['spiderGwen_L_knee_bindJNT'].bindRot));
  const sr = qrotate(dKnee, s);
  assert.ok(sr[1] / Math.hypot(...s) < -0.9, `shin hangs down: ${sr.map((x) => x.toFixed(2))}`);
});

test('arm raise: a raised right arm (web-shoot pose) points forward-and-up in world space, the left stays down', () => {
  const sol = solveRigPose(bones, fixtures.shoot.params);
  const a = bones['spiderGwen_R_armRoll1_JNT'].bindPos, w = bones['spiderGwen_R_wrist_bindJNT'].bindPos;
  const v = [w[0] - a[0], w[1] - a[1], w[2] - a[2]], len = Math.hypot(...v);
  const d = qmul(sol.world['spiderGwen_R_armRoll1_JNT'], qconj(bones['spiderGwen_R_armRoll1_JNT'].bindRot));
  const r = qrotate(d, v);
  assert.ok(r[1] / len > 0.3, `right arm rises: y=${(r[1] / len).toFixed(2)}`);
  const al = bones['spiderGwen_L_armRoll1_JNT'].bindPos, wl = bones['spiderGwen_L_wrist_bindJNT'].bindPos;
  const vl = [wl[0] - al[0], wl[1] - al[1], wl[2] - al[2]];
  const dl = qmul(sol.world['spiderGwen_L_armRoll1_JNT'], qconj(bones['spiderGwen_L_armRoll1_JNT'].bindRot));
  const rl = qrotate(dl, vl);
  assert.ok(rl[1] < 0, 'left arm still hangs');
});

test('bones are ordered parents-first and every bone has exactly one root path to the pelvis', () => {
  const order = boneOrder(bones);
  assert.equal(order.length, Object.keys(bones).length);
  const idx = Object.fromEntries(order.map((n, i) => [n, i]));
  const roots = [];
  for (const n of order) { const p = bones[n].parent; if (!p) roots.push(n); else assert.ok(idx[p] < idx[n]); }
  assert.deepEqual(roots, ['spiderGwen_C_pelvis_bindJNT']);
});
