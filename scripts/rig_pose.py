"""
Reference implementation of the rig posing math (the JS version in src/game/rigPose.js is a port, cross-checked
against this one in tests/rigPose.test.mjs).

Idea: Maya's joint axes are arbitrary (jointOrient), so posing by local axes would be guesswork. Instead every pose
is expressed as a WORLD-SPACE delta rotation per bone (model space: +Y up, +Z forward, +X = the character's left),
applied on top of the bind pose:
        worldRot[b] = delta[b] * bindWorldRot[b]
        localRot[b] = inverse(worldRot[parent]) * worldRot[b]
A bone with no rule inherits its parent's delta, so it just moves rigidly with it.

Pose parameters are the SAME ones the procedural placeholder avatar uses (radians; a NEGATIVE x-rotation swings a hanging
limb FORWARD):  hipY, spineX, spineZ, headX, lThigh, rThigh, lKnee, rKnee, lArmX, lArmZ, rArmX, rArmZ, lElbow, rElbow.
"""
import math
import numpy as np

P = 'spiderGwen_'


def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def qconj(q): return np.array([-q[0], -q[1], -q[2], q[3]])


def qaxis(axis, ang):
    s = math.sin(ang / 2); return np.array([axis[0] * s, axis[1] * s, axis[2] * s, math.cos(ang / 2)])


def Rx(a): return qaxis((1, 0, 0), a)
def Ry(a): return qaxis((0, 1, 0), a)
def Rz(a): return qaxis((0, 0, 1), a)


IDENT = np.array([0.0, 0.0, 0.0, 1.0])
H_SIT, H_STAND_PLACEHOLDER, H_SIT_PLACEHOLDER = 0.14, 0.9, 0.1   # pelvis height above the seat when sitting (m)


def solve(bones, params, hip_stand=None):
    """bones: {name: {parent, bindRot[x,y,z,w], bindPos[x,y,z]}}  ->  (local quaternions {name: q}, pelvis dy in metres)"""
    p = params
    spine1 = P + 'C_spine1_bindJNT'
    pelvis = P + 'C_pelvis_bindJNT'
    hs = hip_stand if hip_stand is not None else bones[pelvis]['bindPos'][1]
    Dspine = qmul(Rz(p['spineZ']), Rx(p['spineX']))
    headRel = p['headX'] - 0.5 * p['spineX']
    delta = {spine1: Dspine,
             P + 'C_neck_bindJNT': qmul(Dspine, Rx(headRel * 0.3)),
             P + 'C_head_bindJNT': qmul(Dspine, Rx(headRel * 0.7))}  # damped: a full counter-tilt lifts the hood off the neck

    def bind_out(side):  # outward angle of the bind arm from the downward vertical
        s = P + side + '_'
        a = np.array(bones[s + 'armRoll1_JNT']['bindPos']); w = np.array(bones[s + 'wrist_bindJNT']['bindPos'])
        v = w - a
        return math.atan2(abs(v[0]), -v[1])

    for side, key, sgn in (('L', 'l', 1), ('R', 'r', -1)):
        s = P + side + '_'
        phi_b = bind_out(side)
        phi_t = 0.12 + abs(p[key + 'ArmZ'])
        theta = sgn * (phi_t - phi_b)           # L: negative (bring arm in), R: positive
        delta[s + 'armRoll1_JNT'] = qmul(Dspine, qmul(Rx(p[key + 'ArmX']), Rz(theta)))
        delta[s + 'elbow_bindJNT'] = qmul(Dspine, qmul(Rx(p[key + 'ArmX'] + p[key + 'Elbow']), Rz(theta)))
        th = p[key + 'Thigh']; kn = p[key + 'Knee']
        delta[s + 'legRoll1_JNT'] = Rx(th)
        delta[s + 'knee_bindJNT'] = Rx(th + kn)
        delta[s + 'ankle_bindJNT'] = Rx(0.35 * (th + kn))

    order, seen = [], set()
    def visit(n):
        if n in seen: return
        par = bones[n]['parent']
        if par: visit(par)
        seen.add(n); order.append(n)
    for n in bones: visit(n)

    D, Wrot, local = {}, {}, {}
    for n in order:
        par = bones[n]['parent']
        D[n] = delta.get(n, D[par] if par else IDENT)
        Wrot[n] = qmul(D[n], np.array(bones[n]['bindRot']))
        local[n] = qmul(qconj(Wrot[par]), Wrot[n]) if par else Wrot[n]

    # pelvis height: linear between "sitting" (0.14 m above the seat) and standing (the bind pelvis height)
    hipY = p['hipY']
    height = H_SIT + (hipY - H_SIT_PLACEHOLDER) * (hs - H_SIT) / (H_STAND_PLACEHOLDER - H_SIT_PLACEHOLDER)
    return local, height - hs


def pose(**kw):
    base = dict(hipY=0.9, spineX=0, spineZ=0, headX=0, lThigh=0, rThigh=0, lKnee=0, rKnee=0, lArmX=0, lArmZ=-0.1, rArmX=0, rArmZ=0.1, lElbow=-0.25, rElbow=-0.25)
    base.update(kw); return base


POSES = {
    'stand': pose(),
    'sit': pose(hipY=0.1, spineX=0.12, headX=-0.06, lThigh=-math.pi / 2, rThigh=-math.pi / 2, lKnee=math.pi / 2, rKnee=math.pi / 2, lArmX=0.3, rArmX=0.3, lArmZ=-0.18, rArmZ=0.18, lElbow=-0.1, rElbow=-0.1),
    'walk': pose(hipY=0.88, lThigh=-0.5, rThigh=0.5, lKnee=0.1, rKnee=0.9, lArmX=0.35, rArmX=-0.35),
    'crouch': pose(hipY=0.48, spineX=0.55, headX=-0.35, lThigh=-1.35, rThigh=-1.2, lKnee=2.2, rKnee=2.0, lArmX=-0.7, rArmX=-0.4, lArmZ=-0.3, rArmZ=0.3, lElbow=-0.2, rElbow=-0.2),
    'shoot': pose(hipY=0.84, spineX=-0.08, headX=-0.25, lThigh=-0.6, rThigh=-0.2, lKnee=0.9, rKnee=0.5, rArmX=-math.pi / 2 - 0.7, rArmZ=0.05, rElbow=0, lArmX=0.6, lArmZ=-0.35),
    'swing': pose(hipY=0.88, spineX=-0.3, spineZ=0.08, headX=-0.3, lThigh=-0.35, rThigh=0.5, lKnee=0.6, rKnee=1.2, rArmX=-math.pi / 2 - 0.9, rArmZ=0.08, rElbow=0, lArmX=0.5, lArmZ=-0.55),
    'jump': pose(hipY=0.88, spineX=0.1, lThigh=-0.9, rThigh=-0.2, lKnee=1.2, rKnee=0.7, lArmX=-1.2, rArmX=-1.2, lArmZ=-0.5, rArmZ=0.5),
}
