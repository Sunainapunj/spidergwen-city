// The opening cinematic, as pure data (no three.js): Gwen stands on the start roof, crouches, leaps to the launch pole with a
// forward flip in a dynamic mid-air pose, grabs the pole with both hands, hangs and sways while the camera approaches, orbits
// (close-up -> side -> wide) and finally lets go; she drops back to the roof and the chase camera takes over. The renderer
// (Game.js) applies `center / yaw / flip / pose` to the real rig and keeps the hands on the pole with a wrist correction.
//
// Time line (seconds):   0 -- 3.0 approach, standing   3.0 -- 3.75 crouch   3.75 -- 4.65 leap + flip   4.65 -- 10.2 hang (orbit)
//                        10.2 -- 10.55 drop   10.55 control returns (camera blends over HANDOFF seconds)
import { mk, lerpPose, POSES } from './poseDriver.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

export const T = { crouch: 3.0, leap: 3.75, grab: 4.65, drop: 10.2, land: 10.55, end: 10.55 };
export const HANDOFF = 1.4; // s: cinematic camera -> chase camera blend after control returns
export const BODY_PIVOT = 0.9; // m above the feet: the body centre the flip rotates about
export const HANG_BELOW_HAND = 1.2; // m: body centre below the grab point while hanging
export const POLE_SURFACE = 0.14; // m from the pole axis to where her hand closes on it
export const HANG_SIDE = 0.42; // m: body centre out to the side of the grip (clear of the pole)

const P = {
  stand: POSES.stand,
  windup: mk({ hipY: 0.55, spineX: 0.5, headX: -0.4, lThigh: -1.2, rThigh: -1.1, lKnee: 2.0, rKnee: 1.9, lArmX: 0.9, rArmX: 0.9, lArmZ: -0.3, rArmZ: 0.3, lElbow: -0.3, rElbow: -0.3 }),
  // closest procedural match for a dynamic mid-air hero pose: one arm reaches for the pole, the other trails; legs split (front knee up,
  // rear leg extended); torso arched and twisted
  leap: mk({ hipY: 0.9, spineX: -0.2, spineZ: 0.2, headX: -0.3, lThigh: -1.3, rThigh: 0.8, lKnee: 1.5, rKnee: 0.25, lArmX: -2.75, rArmX: 0.9, lArmZ: -0.5, rArmZ: 0.8, lElbow: -0.1, rElbow: -0.45 }),
  // one-handed side hang (reference pose): the RIGHT hand grips the side of the pole overhead, the left arm trails low and out,
  // the front knee is drawn up and the rear leg bends back; the torso arches and twists away from the pole
  reach: mk({ hipY: 0.9, spineX: -0.15, spineZ: -0.12, headX: -0.25, lThigh: -1.0, rThigh: 0.45, lKnee: 1.3, rKnee: 1.0, lArmX: 0.2, rArmX: -2.95, lArmZ: -0.9, rArmZ: 0.3, lElbow: -0.35, rElbow: -0.05 }),
  hang: mk({ hipY: 0.9, spineX: -0.22, spineZ: -0.18, headX: -0.3, lThigh: -1.15, rThigh: 0.55, lKnee: 1.55, rKnee: 1.45, lArmX: 0.35, rArmX: -2.9, lArmZ: -0.85, rArmZ: 0.38, lElbow: -0.45, rElbow: -0.05 }),
  fall: POSES.fall,
  land: POSES.crouch,
};

// camera: orbit about the subject. azimuth = heading + PI + theta (theta 0 = directly behind her), r metres, h above the focus.
const KEYS = [
  { t: 0.0, r: 12.5, h: 6.0, th: -0.45, fov: 48 },
  { t: 3.0, r: 4.6, h: 1.0, th: -0.18, fov: 52 },
  { t: 3.75, r: 3.6, h: 0.5, th: 0.55, fov: 54 },
  { t: 4.65, r: 4.6, h: 0.9, th: 1.55, fov: 56 },
  { t: 5.5, r: 2.4, h: 0.1, th: 2.45, fov: 44 }, // close-up on the grab
  { t: 6.9, r: 2.1, h: 0.1, th: 3.3, fov: 42 }, // face / hands
  { t: 8.3, r: 3.8, h: 0.7, th: 4.15, fov: 52 }, // side
  { t: 9.6, r: 8.5, h: 3.4, th: 5.0, fov: 58 }, // wide, city behind
  { t: 10.55, r: 8.0, h: 3.0, th: 5.55, fov: 58 },
];

function catmull1(p0, p1, p2, p3, u) {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}
function keyAt(t, field) {
  const n = KEYS.length;
  let i = 0;
  while (i < n - 2 && t > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const u = clamp((t - a.t) / (b.t - a.t), 0, 1);
  const p0 = KEYS[Math.max(0, i - 1)][field], p3 = KEYS[Math.min(n - 1, i + 2)][field];
  return catmull1(p0, a[field], b[field], p3, u);
}

// Swing of the body about the grab point while she hangs. Always >= 0 (feet trail AWAY from the pole): swinging towards the pole
// would pass her body through it. Arrival swing that settles into a gentle sway.
export const swingAngle = (h) => Math.max(0, 0.17 * (1 - Math.cos(h * 2.6)) * Math.exp(-h * 0.45) + 0.035 * (1 - Math.cos(h * 1.7)));

export class Cinematic {
  /**
   * @param {{stand:{x,y,z}, heading:number, grab:{x,y,z}}} g  stand = standing spot on the roof, grab = where her hands hold the pole
   */
  constructor(g) {
    this.g = g;
    this.t = 0;
    this.done = false; // true once control has returned
    this.afterT = 0; // seconds since control returned (camera blend clock)
    this.heading = g.heading;
    this.fx = Math.sin(g.heading); this.fz = Math.cos(g.heading);
    this.start = { x: g.stand.x, y: g.stand.y + BODY_PIVOT, z: g.stand.z };
    // Side hang: her right hand grips the SIDE of the pole (on the pole's surface, towards her left), and her body hangs out to
    // her left of it, so the body never passes through the pole. lx/lz = her left in world space.
    this.lx = Math.cos(g.heading); this.lz = -Math.sin(g.heading);
    this.grip = { x: g.grab.x + this.lx * POLE_SURFACE, y: g.grab.y, z: g.grab.z + this.lz * POLE_SURFACE };
    this.hangF = -0.2; // a little short of the pole along her heading
    this.hangCenter = this._hangVec(0);
    this.dropPoint = { x: this.hangCenter.x, y: g.stand.y, z: this.hangCenter.z };
    this._ev = new Set();
  }

  skip() { this.t = Math.max(this.t, T.land); }

  /** Where the avatar's feet stand when control returns. */
  get landing() { return { ...this.dropPoint }; }

  /** Advance and return everything the renderer needs for this frame. */
  update(dt) {
    this.t = Math.min(this.t + dt, T.end + 100);
    const f = this.frame(this.t);
    f.events = [];
    for (const [name, at] of [['crouch', T.crouch], ['leap', T.leap], ['grab', T.grab], ['release', T.drop], ['land', T.land]]) {
      if (this.t >= at && !this._ev.has(name)) { this._ev.add(name); f.events.push(name); }
    }
    if (this.t >= T.land) { this.afterT = this.t - T.land; this.done = true; }
    return f;
  }

  _hangVec(a) { // body centre while hanging, swung by angle a about the grip (a>0: head tips forward, feet trail back)
    const u = -HANG_BELOW_HAND, fo = this.hangF, G = this.grip;
    const f2 = fo * Math.cos(a) + u * Math.sin(a), u2 = u * Math.cos(a) - fo * Math.sin(a);
    return { x: G.x + this.fx * f2 + this.lx * HANG_SIDE, y: G.y + u2, z: G.z + this.fz * f2 + this.lz * HANG_SIDE };
  }

  frame(t) {
    const g = this.g;
    let center, flip = 0, pose, rate = 14, osc = null, grabW = 0, phase;
    if (t < T.crouch) {
      phase = 'approach';
      center = this.start; pose = P.stand; osc = 'idle';
    } else if (t < T.leap) {
      phase = 'crouch';
      const k = smooth((t - T.crouch) / (T.leap - T.crouch));
      pose = lerpPose(P.stand, P.windup, k); rate = 30;
      center = this.start; // the pose itself lowers the hips; the feet stay on the roof
    } else if (t < T.grab) {
      phase = 'leap';
      const u = (t - T.leap) / (T.grab - T.leap);
      const s0 = this.start;
      const e = this._hangVec(0);
      const arc = 4 * 1.0 * u * (1 - u);
      center = { x: lerp(s0.x, e.x, smooth(u * 1.05)), y: lerp(s0.y, e.y, u) + arc, z: lerp(s0.z, e.z, smooth(u * 1.05)) };
      flip = TAU * smooth((u - 0.08) / 0.8);
      pose = u < 0.55 ? lerpPose(P.windup, P.leap, smooth(u / 0.3)) : lerpPose(P.leap, P.reach, smooth((u - 0.55) / 0.45));
      rate = 30;
      grabW = smooth((u - 0.55) / 0.45); // the hands are pulled onto the pole as she arrives
    } else if (t < T.drop) {
      phase = 'hang';
      const h = t - T.grab;
      const a = swingAngle(h);
      center = this._hangVec(a); flip = a;
      pose = lerpPose(P.reach, P.hang, smooth(h / 0.5)); osc = 'sway'; rate = 20;
      grabW = 1;
    } else {
      phase = t < T.land ? 'drop' : 'land';
      const h = t - T.drop;
      const aD = swingAngle(T.drop - T.grab);
      const c0 = this._hangVec(aD);
      center = { x: lerp(c0.x, this.dropPoint.x, smooth(h / 0.3)), y: Math.max(g.stand.y + BODY_PIVOT, c0.y - 0.5 * 22 * h * h), z: lerp(c0.z, this.dropPoint.z, smooth(h / 0.3)) };
      pose = lerpPose(P.hang, P.land, smooth(h / 0.3)); rate = 30;
      flip = lerp(aD, 0, smooth(h / 0.25));
      grabW = 1 - smooth(h / 0.12);
      if (t >= T.land) { center = { x: this.dropPoint.x, y: g.stand.y + BODY_PIVOT, z: this.dropPoint.z }; flip = 0; }
    }
    // camera: an orbit about a focus that follows the body (and eases onto the pole while she hangs)
    const tc = Math.min(t, KEYS[KEYS.length - 1].t);
    const r = keyAt(tc, 'r'), h = keyAt(tc, 'h'), th = keyAt(tc, 'th'), fov = keyAt(tc, 'fov');
    const az = this.heading + Math.PI + th;
    const up = 0.35 + 0.75 * smooth((t - T.leap) / (T.grab - T.leap + 0.6)) * (t < T.drop ? 1 : 1 - smooth((t - T.drop) / 0.35)); // while she hangs, frame the hands + torso
    const focus = { x: center.x, y: center.y + up, z: center.z };
    const cam = {
      position: { x: focus.x + Math.sin(az) * r, y: focus.y + h, z: focus.z + Math.cos(az) * r },
      lookAt: focus, fov,
    };
    return { t, phase, center, yaw: this.heading, flip, pose, poseRate: rate, poseOsc: osc, grabW, grab: this.grip, grabHand: 'R', cam, control: t >= T.land };
  }
}

/** Blend two camera poses (cinematic -> gameplay) with an eased weight k in 0..1. */
export function blendCamera(a, b, k) {
  const s = smooth(k);
  const m = (p, q) => ({ x: lerp(p.x, q.x, s), y: lerp(p.y, q.y, s), z: lerp(p.z, q.z, s) });
  const out = { position: m(a.position, b.position), lookAt: m(a.lookAt, b.lookAt), fov: lerp(a.fov, b.fov, s) };
  if (a.roll || b.roll) out.roll = lerp(a.roll || 0, b.roll || 0, s);
  return out;
}

// ---- Opening perch (reference pose): she hangs off the outer CORNER EDGE of the start building, one hand gripping the edge
// overhead, the city behind her, until the player presses a key; then she vaults up onto the roof and control begins.
// Same frame interface as Cinematic, so Game.js drives both the same way.
export const PERCH = { vault: 0.8 };
const PP = {
  // LEFT hand grips the edge above and behind her head; the right arm hangs loose along the body; the left (near) knee is
  // drawn high with the foot pressed on the edge, the right leg bends back below; the body leans out and twists to camera
  hang: mk({ hipY: 0.88, spineX: -0.12, spineZ: 0.16, spineY: 0.32, headX: 0.12, headY: -0.15,
    lArmX: -2.75, lArmZ: -0.55, lElbow: -0.12, rArmX: 0.12, rArmZ: 0.26, rElbow: -0.55,
    lThigh: -1.75, lThighZ: 0.5, lKnee: 2.1, rThigh: 0.22, rThighZ: 0.1, rKnee: 0.6 }),
  pull: mk({ hipY: 0.7, spineX: 0.45, headX: -0.3, lThigh: -1.5, rThigh: -1.3, lKnee: 2.1, rKnee: 2.0, lArmX: -1.0, rArmX: -1.0, lArmZ: -0.4, rArmZ: 0.4, lElbow: -1.2, rElbow: -1.2 }),
};

export class Perch {
  /**
   * @param {{grip:{x,y,z}, heading:number, stand:{x,y,z}, standHeading:number}} g
   *   grip = where her left hand holds the wall; heading = the way she faces (along the wall, the wall on her left, towards
   *   the camera); stand = where she lands on the roof
   */
  constructor(g) {
    this.g = g;
    this.t = 0; this.done = false; this.afterT = 0;
    this.released = -1; // time the player let her go (-1: still hanging)
    this.heading = g.standHeading;
    const h = g.heading;
    this.fx = Math.sin(h); this.fz = Math.cos(h);
    this.lx = Math.cos(h); this.lz = -Math.sin(h); // her left in world space (the building side)
    this.center = { x: g.grip.x - this.lx * 0.42, y: g.grip.y - 1.02, z: g.grip.z - this.lz * 0.42 };
    this._ev = new Set();
  }
  skip() { if (this.released < 0) this.released = this.t; }
  get landing() { return { ...this.g.stand }; }
  update(dt) {
    this.t += dt;
    const f = this.frame(this.t);
    f.events = [];
    if (this.released >= 0 && !this._ev.has('leap')) { this._ev.add('leap'); f.events.push('leap'); }
    if (f.control && !this._ev.has('land')) { this._ev.add('land'); f.events.push('land'); this.done = true; }
    return f;
  }
  frame(t) {
    const g = this.g, c0 = this.center;
    let center = c0, pose = PP.hang, yaw = g.heading, roll = -0.2, grabW = 1, rate = 12, osc = 'cling', control = false, phase = 'perch';
    // a slow hanging sway (pendulum about the grip) so she is alive while waiting
    const sw = 0.05 * Math.sin(t * 1.3);
    center = { x: c0.x - this.lx * sw * 0.6, y: c0.y, z: c0.z - this.lz * sw * 0.6 };
    roll += sw;
    if (this.released >= 0) {
      phase = 'vault';
      const u = clamp((t - this.released) / PERCH.vault, 0, 1), s = smooth(u);
      const S = { x: g.stand.x, y: g.stand.y + BODY_PIVOT, z: g.stand.z };
      center = { x: lerp(center.x, S.x, s), y: lerp(center.y, S.y, s) + 1.6 * Math.sin(Math.PI * u), z: lerp(center.z, S.z, s) };
      pose = u < 0.5 ? lerpPose(PP.hang, PP.pull, smooth(u / 0.5)) : lerpPose(PP.pull, POSES.stand, smooth((u - 0.5) / 0.5));
      let dy = g.standHeading - g.heading; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      yaw = g.heading + dy * s; roll = lerp(roll, 0, s);
      grabW = 1 - smooth(u / 0.18); rate = 22; osc = null;
      control = u >= 1;
    }
    // camera: in front of her, a little below, the building edge on one side and the skyline behind her (reference framing)
    // she faces along the wall (the wall on her left); the camera is ahead of her and a little out from the wall, so the
    // facade recedes on one side of the frame and the open city fills the other
    const ox = -this.lx, oz = -this.lz; // away from the wall
    const drift = 0.08 * Math.sin(t * 0.35);
    const dist = 3.3;
    const pos = { x: c0.x + this.fx * dist + ox * (0.9 + drift), y: c0.y - 0.35, z: c0.z + this.fz * dist + oz * (0.9 + drift) };
    const look = { x: c0.x + ox * 0.55, y: c0.y + 0.3, z: c0.z + oz * 0.55 };
    const cam = phase === 'vault'
      ? { position: { x: pos.x, y: pos.y + 1.5 * smooth((t - this.released) / PERCH.vault), z: pos.z }, lookAt: { x: center.x, y: center.y + 0.3, z: center.z }, fov: 50 }
      : { position: pos, lookAt: look, fov: 50 };
    return { t, phase, center, yaw, flip: 0, roll, pose, poseRate: rate, poseOsc: osc, grabW, grab: g.grip, grabHand: 'L', pole: null, cam, control };
  }
}

/**
 * Opening fly-in: the camera races down a street between the buildings, climbs into the sky, swoops down to Spider-Gwen
 * standing on the start roof, circles in front of her and settles beside her shoulder; then control returns.
 * `keys` = [{t, pos:{x,y,z}, look:{x,y,z}, fov}] (built by Game.js from the real city so the street is clear).
 * Positions / look targets follow a time-parameterised Hermite (Catmull-Rom) spline: smooth, no corners, and the last key
 * has zero velocity so the camera eases to a stop.
 */
export class FlyIn {
  constructor({ stand, heading, keys }) {
    this.stand = stand; this.heading = heading; this.keys = keys;
    this.duration = keys[keys.length - 1].t;
    this.t = 0; this.done = false; this._ev = new Set();
  }
  get landing() { return { ...this.stand }; }
  skip() { this.t = Math.max(this.t, this.duration - 1.4); } // jump to the last swoop beside her
  _spline(t, k) {
    const K = this.keys, n = K.length;
    t = clamp(t, 0, this.duration);
    let i = 0; while (i < n - 2 && t > K[i + 1].t) i++;
    const a = K[i], b = K[i + 1], dt = b.t - a.t, u = clamp((t - a.t) / dt, 0, 1);
    const tan = (j) => {
      if (j === n - 1) return { x: 0, y: 0, z: 0 }; // ease to a stop
      const p = K[Math.max(0, j - 1)], q = K[Math.min(n - 1, j + 1)], span = q.t - p.t;
      return { x: (q[k].x - p[k].x) / span, y: (q[k].y - p[k].y) / span, z: (q[k].z - p[k].z) / span };
    };
    const m0 = tan(i), m1 = tan(i + 1);
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    const f = (c) => h00 * a[k][c] + h10 * dt * m0[c] + h01 * b[k][c] + h11 * dt * m1[c];
    return { x: f('x'), y: f('y'), z: f('z'), fov: lerp(a.fov, b.fov, smooth(u)) };
  }
  update(dt) {
    this.t += dt;
    const f = this.frame(this.t);
    f.events = [];
    if (f.control && !this._ev.has('land')) { this._ev.add('land'); this.done = true; }
    return f;
  }
  frame(t) {
    const p = this._spline(t, 'pos'), l = this._spline(t, 'look');
    const S = this.stand;
    // she stands at the roof edge looking out over the city; a slow breath so she is alive
    const center = { x: S.x, y: S.y + BODY_PIVOT, z: S.z };
    return {
      t, phase: 'flyin', center, yaw: this.heading, flip: 0, roll: 0, pose: POSES.stand, poseRate: 8, poseOsc: null,
      grabW: 0, grab: null, grabHand: 'R', pole: null,
      cam: { position: { x: p.x, y: p.y, z: p.z }, lookAt: { x: l.x, y: l.y, z: l.z }, fov: p.fov },
      control: t >= this.duration,
    };
  }
}
