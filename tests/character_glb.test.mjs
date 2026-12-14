import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readGlb, accessor, trsToMatrix, mul, GWEN_GLB } from './glbHelper.mjs';

const g = readGlb(GWEN_GLB);
const J = g.json;
const skin = J.skins[0];

function worldMatrices() {
  const W = new Array(J.nodes.length), parent = {};
  J.nodes.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
  const get = (i) => {
    if (W[i]) return W[i];
    const n = J.nodes[i];
    const L = trsToMatrix(n.translation, n.rotation, n.scale);
    return (W[i] = i in parent ? mul(get(parent[i]), L) : L);
  };
  J.nodes.forEach((_, i) => get(i));
  return W;
}

test('structure: one skin of 92 joints, 4 skinned meshes, 2 textures, small file', () => {
  assert.equal(J.skins.length, 1);
  assert.equal(skin.joints.length, 92);
  const meshNodes = J.nodes.filter((n) => n.mesh !== undefined);
  assert.deepEqual(meshNodes.map((n) => n.name), ['body', 'mask', 'shoes', 'hoodie']);
  assert.ok(meshNodes.every((n) => n.skin === 0));
  assert.equal(J.materials.length, 2);
  assert.equal(J.images.length, 2);
  assert.ok(fs.statSync(GWEN_GLB).size < 2e6, 'under 2 MB');
  const tris = J.meshes.map((m) => J.accessors[m.primitives[0].indices].count / 3);
  assert.deepEqual(tris, [8392, 808, 798, 864]);
});

test('bind pose is consistent: jointWorld * inverseBindMatrix = identity for all 92 joints', () => {
  const W = worldMatrices();
  const ibm = accessor(g, skin.inverseBindMatrices);
  let worst = 0;
  skin.joints.forEach((jn, j) => {
    const M = mul(W[jn], Array.from(ibm.slice(j * 16, j * 16 + 16)));
    for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(M[k] - (k % 5 === 0 ? 1 : 0)));
  });
  assert.ok(worst < 2e-4, `worst deviation from identity ${worst}`);
});

test('skin weights are valid: indices in range, weights non-negative, sum to 1, no unskinned vertex', () => {
  let verts = 0;
  for (const m of J.meshes) {
    const at = m.primitives[0].attributes;
    const j = accessor(g, at.JOINTS_0), w = accessor(g, at.WEIGHTS_0);
    const n = j.length / 4;
    verts += n;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < 4; k++) {
        assert.ok(j[i * 4 + k] < skin.joints.length, 'joint index in range');
        assert.ok(w[i * 4 + k] >= 0);
        s += w[i * 4 + k];
      }
      assert.ok(Math.abs(s - 1) < 1e-3, `${m.name} vertex ${i}: weights sum ${s}`);
    }
  }
  assert.equal(verts, 4877 + 440 + 458 + 542);
});

test('geometry: 1.7 m tall, feet on y=0, symmetric, faces +Z, all values finite, UVs finite', () => {
  let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
  for (const m of J.meshes) {
    const at = m.primitives[0].attributes;
    const p = accessor(g, at.POSITION), uv = accessor(g, at.TEXCOORD_0), nrm = accessor(g, at.NORMAL);
    for (const arr of [p, uv, nrm]) assert.ok(arr.every(Number.isFinite), `${m.name}: non-finite values`);
    for (let i = 0; i < p.length; i += 3) { minY = Math.min(minY, p[i + 1]); maxY = Math.max(maxY, p[i + 1]); minX = Math.min(minX, p[i]); maxX = Math.max(maxX, p[i]); }
  }
  assert.ok(Math.abs(maxY - minY - 1.7) < 0.01, `height ${maxY - minY}`);
  assert.ok(Math.abs(minY) < 0.01, `feet at ${minY}`);
  assert.ok(Math.abs(maxX + minX) < 0.02, `symmetric: ${minX}..${maxX}`);
  const bones = J.nodes.find((n) => n.extras && n.extras.gwen).extras.gwen.bones;
  assert.ok(bones.spiderGwen_L_ball_bindJNT.bindPos[2] > bones.spiderGwen_L_ankle_bindJNT.bindPos[2], 'toes are in front of the ankle: +Z is forward');
  assert.ok(bones.spiderGwen_L_wrist_bindJNT.bindPos[0] > 0 && bones.spiderGwen_R_wrist_bindJNT.bindPos[0] < 0, 'L = +X, R = -X');
});

test('rig description covers every joint exactly once and the textures are real JPEGs', () => {
  const rig = J.nodes.find((n) => n.extras && n.extras.gwen).extras.gwen;
  const names = skin.joints.map((i) => J.nodes[i].name).sort();
  assert.deepEqual(Object.keys(rig.bones).sort(), names);
  assert.equal(names.filter((n) => !rig.bones[n].parent).length, 1);
  for (const im of J.images) {
    const v = J.bufferViews[im.bufferView];
    const start = g.binStart + (v.byteOffset || 0);
    assert.equal(g.buf[start], 0xff); assert.equal(g.buf[start + 1], 0xd8); // JPEG SOI
  }
  assert.ok(Math.abs(rig.height - 1.7) < 1e-9);
});

test('required joints for the pose pipeline all exist', () => {
  const rig = J.nodes.find((n) => n.extras && n.extras.gwen).extras.gwen.bones;
  for (const side of ['L', 'R']) {
    for (const b of ['armRoll1_JNT', 'elbow_bindJNT', 'wrist_bindJNT', 'legRoll1_JNT', 'knee_bindJNT', 'ankle_bindJNT', 'ball_bindJNT']) assert.ok(rig[`spiderGwen_${side}_${b}`], `${side}_${b}`);
  }
  for (const b of ['pelvis', 'spine1', 'neck', 'head']) assert.ok(rig[`spiderGwen_C_${b}_bindJNT`], b);
});
