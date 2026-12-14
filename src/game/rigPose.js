// Spider-Gwen rig posing math. Pure (no three.js): unit-tested in Node and cross-checked against the Python
// reference (scripts/rig_pose.py) on every pose.
//
// Maya's joint axes are arbitrary, so posing by local axes would be guesswork. Instead every pose is a WORLD-SPACE
// delta rotation per bone (model space: +Y up, +Z forward, +X = the character's left), applied on top of the bind pose:
//     worldRot[b] = delta[b] * bindWorldRot[b]
//     localRot[b] = inverse(worldRot[parent]) * worldRot[b]
// A bone with no rule inherits its parent's delta, so it simply moves rigidly with it.
//
// Pose parameters are the same ones the procedural placeholder uses (radians; a NEGATIVE x-rotation swings a hanging
// limb FORWARD): hipY, spineX, spineZ, headX, lThigh, rThigh, lKnee, rKnee, lArmX, lArmZ, rArmX, rArmZ, lElbow, rElbow.

const P = 'spiderGwen_';

export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qconj = (q) => [-q[0], -q[1], -q[2], q[3]];
export const qaxis = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };
export const Rx = (a) => qaxis([1, 0, 0], a);
export const Rz = (a) => qaxis([0, 0, 1], a);
export const Ry = (a) => qaxis([0, 1, 0], a);
export const IDENT = [0, 0, 0, 1];
export function qrotate(q, v) { // rotate vector v by unit quaternion q
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}

const H_SIT = 0.14; // pelvis height above the seat when sitting (m)
const H_STAND_PLACEHOLDER = 0.9, H_SIT_PLACEHOLDER = 0.1; // the placeholder pose table's hipY at the two extremes

/** Parents-first order of bone names. */
export function boneOrder(bones) {
  const order = [], seen = new Set();
  const visit = (n) => { if (seen.has(n)) return; const p = bones[n].parent; if (p) visit(p); seen.add(n); order.push(n); };
  Object.keys(bones).forEach(visit);
  return order;
}

/**
 * @param {Record<string,{parent:string|null, bindRot:number[], bindPos:number[]}>} bones  rig description embedded in the GLB
 * @param {object} p pose parameters
 * @param {{order?:string[]}} [opts] pass a precomputed boneOrder() for speed
 * @returns {{local: Record<string, number[]>, dy: number, world: Record<string, number[]>}}
 *   local quaternions to assign to each bone, the pelvis height offset (m), and the resulting world rotations
 */
export function solveRigPose(bones, p, opts = {}) {
  const spine1 = P + 'C_spine1_bindJNT', pelvis = P + 'C_pelvis_bindJNT';
  const hs = bones[pelvis].bindPos[1];
  const Dspine = qmul(Ry(p.spineY || 0), qmul(Rz(p.spineZ), Rx(p.spineX)));
  const headRel = p.headX - 0.5 * p.spineX;
  const delta = {
    [spine1]: Dspine,
    [P + 'C_neck_bindJNT']: qmul(Ry((p.headY || 0) * 0.35), qmul(Dspine, Rx(headRel * 0.3))),
    [P + 'C_head_bindJNT']: qmul(Ry(p.headY || 0), qmul(Dspine, Rx(headRel * 0.7))), // damped: a full counter-tilt lifts the hood off the neck
  };
  const bindOut = (side) => {
    const a = bones[P + side + '_armRoll1_JNT'].bindPos, w = bones[P + side + '_wrist_bindJNT'].bindPos;
    return Math.atan2(Math.abs(w[0] - a[0]), -(w[1] - a[1]));
  };
  for (const [side, key, sgn] of [['L', 'l', 1], ['R', 'r', -1]]) {
    const s = P + side + '_';
    const phiB = bindOut(side), phiT = 0.12 + Math.abs(p[key + 'ArmZ']);
    const theta = sgn * (phiT - phiB); // L: negative (bring the arm in), R: positive
    delta[s + 'armRoll1_JNT'] = qmul(Dspine, qmul(Rx(p[key + 'ArmX']), Rz(theta)));
    delta[s + 'elbow_bindJNT'] = qmul(Dspine, qmul(Rx(p[key + 'ArmX'] + p[key + 'Elbow']), Rz(theta)));
    const th = p[key + 'Thigh'], kn = p[key + 'Knee'];
    const splay = Rz(sgn * (p[key + 'ThighZ'] || 0)); // +X is her left: the left leg splays with +Z rotation, the right with -Z
    delta[s + 'legRoll1_JNT'] = qmul(splay, Rx(th));
    delta[s + 'knee_bindJNT'] = qmul(splay, Rx(th + kn));
    delta[s + 'ankle_bindJNT'] = qmul(splay, Rx(0.35 * (th + kn)));
  }

  const order = opts.order || boneOrder(bones);
  const D = {}, W = {}, local = {};
  for (const n of order) {
    const par = bones[n].parent;
    D[n] = delta[n] || (par ? D[par] : IDENT);
    W[n] = qmul(D[n], bones[n].bindRot);
    local[n] = par ? qmul(qconj(W[par]), W[n]) : W[n];
  }
  const height = H_SIT + (p.hipY - H_SIT_PLACEHOLDER) * (hs - H_SIT) / (H_STAND_PLACEHOLDER - H_SIT_PLACEHOLDER);
  return { local, dy: height - hs, world: W };
}
