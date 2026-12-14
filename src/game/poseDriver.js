// Turns the character's game state into body-pose parameters. Pure (no three.js): shared by the procedural
// placeholder and the rigged Spider-Gwen, and unit-tested in Node.
//
// Rotation conventions (character faces +Z): a NEGATIVE rotation about X swings a hanging limb FORWARD.
//   thigh -PI/2 = thigh horizontal, forward;  knee +PI/2 then makes the shin hang straight down.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// lThighZ / rThighZ: thigh splayed OUT to the side (positive = away from the body's centre line); spineY / headY: twist / turn
// towards her left (positive). All default to 0, so every older pose is unchanged.
export const KEYS = ['hipY', 'spineX', 'spineZ', 'spineY', 'headX', 'headY', 'lThigh', 'rThigh', 'lThighZ', 'rThighZ', 'lKnee', 'rKnee', 'lArmX', 'lArmZ', 'rArmX', 'rArmZ', 'lElbow', 'rElbow'];
export const mk = (o) => ({ hipY: 0.9, spineX: 0, spineZ: 0, spineY: 0, headX: 0, headY: 0, lThigh: 0, rThigh: 0, lThighZ: 0, rThighZ: 0, lKnee: 0, rKnee: 0, lArmX: 0, lArmZ: -0.1, rArmX: 0, rArmZ: 0.1, lElbow: -0.25, rElbow: -0.25, ...o });
export const lerpPose = (a, b, k) => { const o = {}; for (const key of KEYS) o[key] = lerp(a[key], b[key], k); return o; };

export const POSES = {
  stand: mk({}),
  sit: mk({ hipY: 0.1, spineX: 0.12, headX: -0.06, lThigh: -Math.PI / 2, rThigh: -Math.PI / 2, lKnee: Math.PI / 2, rKnee: Math.PI / 2, lArmX: 0.3, rArmX: 0.3, lArmZ: -0.18, rArmZ: 0.18, lElbow: -0.1, rElbow: -0.1 }),
  crouch: mk({ hipY: 0.48, spineX: 0.55, headX: -0.35, lThigh: -1.35, rThigh: -1.2, lKnee: 2.2, rKnee: 2.0, lArmX: -0.7, rArmX: -0.4, lArmZ: -0.3, rArmZ: 0.3, lElbow: -0.2, rElbow: -0.2 }),
  jumpUp: mk({ hipY: 0.88, spineX: 0.1, lThigh: -0.9, rThigh: -0.2, lKnee: 1.2, rKnee: 0.7, lArmX: -1.2, rArmX: -1.2, lArmZ: -0.5, rArmZ: 0.5 }),
  fall: mk({ hipY: 0.9, lThigh: -0.3, rThigh: 0.1, lKnee: 0.3, rKnee: 0.3, lArmX: -0.3, rArmX: -0.3, lArmZ: -0.7, rArmZ: 0.7 }),
  // spider crawl on a wall, facing it: hands wide and above the shoulders with the elbows bent out, knees splayed wide to the
  // sides (frog-like) with the feet tucked under the hips against the surface, chest close to the wall, head up the wall
  wall: mk({ hipY: 0.74, spineX: 0.18, headX: -0.55, lThigh: -1.05, rThigh: -1.2, lThighZ: 0.95, rThighZ: 0.95, lKnee: 1.95, rKnee: 2.05, lArmX: -2.65, rArmX: -2.25, lArmZ: -0.62, rArmZ: 0.62, lElbow: -0.85, rElbow: -1.05 }),
  mantle: mk({ hipY: 0.6, spineX: 0.7, headX: -0.4, lThigh: -1.3, rThigh: -0.9, lKnee: 1.9, rKnee: 1.5, lArmX: -0.9, rArmX: -0.9, lArmZ: -0.35, rArmZ: 0.35, lElbow: -1.4, rElbow: -1.4 }),
  fling: mk({ hipY: 0.9, spineX: -0.28, spineY: -0.1, headX: -0.3, lArmX: -1.35, lArmZ: -1.25, rArmX: -0.9, rArmZ: 1.15, lElbow: -0.35, rElbow: -0.4, lThigh: -0.95, rThigh: 0.45, lKnee: 1.45, rKnee: 0.45, lThighZ: 0.3, rThighZ: 0.22 }),
  arrive: mk({ hipY: 0.82, spineX: 0.15, headX: -0.1, lThigh: -0.8, rThigh: -0.5, lKnee: 0.6, rKnee: 0.3, lArmX: -0.9, rArmX: -0.9, lArmZ: -0.5, rArmZ: 0.5 }),
};

export class PoseDriver {
  /**
   * @param {{walkSpeed:number, runSpeed:number}} playerCfg
   * @param {{legLength:number}} opts hip-to-ground length in metres, so the stride matches ground speed (no foot sliding)
   */
  constructor(playerCfg, opts = {}) {
    this.cfg = playerCfg;
    this.legLength = opts.legLength ?? 0.88;
    this.cur = { ...POSES.stand };
    this.phase = 0;
    this.time = 0;
    this.walkW = 0; // 0..1: how much of the walk cycle is blended in (so starting / stopping never pops)
    this.lastRun = 0;
    this.leanS = 0; // smoothed whole-body lean
    this.cphase = 0; // climb-cycle phase (advances with wall movement)
    this.climbW = 0; // 0..1 blend of the climb cycle
    this.climbDir = 1;
  }

  _target(st) {
    const t = st.t, c = this.cfg;
    const run = clamp((st.hspeed - c.walkSpeed) / (c.runSpeed - c.walkSpeed), 0, 1);
    switch (st.state) {
      case 'sitting': return { pose: POSES.sit, rate: 8, osc: 'sit' };
      case 'standup': {
        const p = smooth(t / st.standUpTime);
        return { pose: lerpPose(POSES.sit, POSES.stand, p), rate: 14, osc: 'sit', oscK: 1 - p };
      }
      case 'wall': {
        const moving = Math.abs(st.climb || 0) > 0.05 || Math.abs(st.lat || 0) > 0.05;
        return { pose: POSES.wall, rate: 9, osc: moving ? 'climb' : 'cling', climb: st.climb || 0, lat: st.lat || 0 };
      }
      case 'mantle': return { pose: POSES.mantle, rate: 12, osc: null };
      case 'ground':
        if (st.hspeed > 0.25) return { pose: POSES.stand, rate: 12, osc: 'walk', run };
        return { pose: POSES.stand, rate: 8, osc: 'idle' };
      case 'dash': return { pose: POSES.stand, rate: 14, osc: 'walk', run: 1 }; // web-travel sprint before the leap
      case 'air': {
        // flung off a web at speed: arms and legs open wide (a split-leg spread), then gather for the next shot / the fall
        if ((st.hspeed || 0) > 7 && st.vy > -4) return { pose: POSES.fling, rate: 8, osc: null };
        return { pose: st.vy > -2 ? POSES.jumpUp : POSES.fall, rate: 10, osc: null };
      }
      case 'shoot': return {
        pose: mk({ hipY: 0.84, spineX: -0.08, headX: -0.25, lThigh: -0.6, rThigh: -0.2, lKnee: 0.9, rKnee: 0.5, rArmX: -Math.PI / 2 - st.aimPitch, rArmZ: 0.05, rElbow: 0, lArmX: 0.6, lArmZ: -0.35 }),
        rate: 10, osc: null, // snappy but not instant: the arm is up well within the 0.25-0.4 s the web takes to fly
      };
      case 'swing': {
        // one hand on the web, the free arm thrown out behind for balance. Down the arc the legs stretch long and trail; up
        // the far side the knees tuck in (the classic swing silhouette), ready to fling off at the top
        const up = smooth(((st.vy || 0) + 3) / 7);
        const aim = -Math.PI / 2 - clamp(st.aimPitch, 0.2, 1.3);
        const down = mk({ hipY: 0.9, spineX: -0.22, spineZ: 0.1, spineY: 0.12, headX: -0.25, lThigh: 0.15, rThigh: 0.4, lKnee: 0.35, rKnee: 0.75, lThighZ: 0.06, rThighZ: 0.06, rArmX: aim, rArmZ: 0.1, rElbow: -0.05, lArmX: 0.75, lArmZ: -0.85, lElbow: -0.3 });
        const tuck = mk({ hipY: 0.86, spineX: 0.05, spineZ: 0.1, spineY: 0.12, headX: -0.35, lThigh: -1.25, rThigh: -0.75, lKnee: 1.8, rKnee: 1.45, lThighZ: 0.25, rThighZ: 0.2, rArmX: aim, rArmZ: 0.1, rElbow: -0.15, lArmX: 0.3, lArmZ: -1.05, lElbow: -0.55 });
        return { pose: lerpPose(down, tuck, up), rate: 7, osc: 'sway' };
      }
      case 'free': {
        // dual webs: each arm reaches towards its own anchor when that web is out, otherwise it trails back; legs tuck and trail
        const aL = st.webL, aR = st.webR; // {pitch, yaw} relative to the body, or null
        const both = aL && aR;
        const arm = (w, side) => (w
          ? { x: -Math.PI / 2 - clamp(w.pitch, -0.2, 1.35), z: side * (0.1 + clamp(Math.abs(w.yaw || 0) * 0.6, 0, 0.7)) }
          : { x: 0.55, z: side * 0.45 });
        const l = arm(aL, -1), r = arm(aR, 1);
        return {
          pose: mk({ hipY: 0.88, spineX: both ? -0.2 : -0.3, spineZ: (aR ? -0.1 : 0) + (aL ? 0.1 : 0), headX: -0.3, lThigh: -0.45, rThigh: 0.35, lKnee: 0.7, rKnee: 1.3, lArmX: l.x, rArmX: r.x, lArmZ: l.z, rArmZ: r.z, lElbow: aL ? 0 : -0.5, rElbow: aR ? 0 : -0.5 }),
          rate: 11, osc: 'sway',
        };
      }
      case 'cine': return { pose: mk(st.cinePose || {}), rate: st.cineRate || 10, osc: st.cineOsc || null };
      case 'arrive': return { pose: POSES.arrive, rate: 8, osc: null };
      case 'landing': {
        const k = smooth(t / 0.12) * (1 - smooth((t - 0.12) / Math.max(0.1, st.landTime - 0.12)));
        return { pose: lerpPose(POSES.stand, POSES.crouch, k), rate: 20, osc: null };
      }
      default: return { pose: POSES.stand, rate: 8, osc: 'idle' };
    }
  }

  /**
   * Advance one frame. Returns the final pose parameters (smoothed pose + procedural oscillation) plus `lean`,
   * a whole-body pitch into the swing. `headX` is the raw head parameter: the consumer applies the
   * spine counter-tilt itself (the placeholder subtracts 0.5*spineX, the rig does it inside solveRigPose).
   */
  step(dt, st) {
    this.time += dt;
    const time = this.time;
    const tg = this._target(st);
    const k = 1 - Math.exp(-tg.rate * dt);
    for (const key of KEYS) this.cur[key] += (tg.pose[key] - this.cur[key]) * k;

    const o = { hipY: 0, spineX: 0, spineZ: 0, headX: 0, lThigh: 0, rThigh: 0, lKnee: 0, rKnee: 0, lArmX: 0, rArmX: 0 };
    if (tg.osc === 'sit') {
      const a = tg.oscK ?? 1;
      o.lKnee = Math.sin(time * 1.5) * 0.14 * a;
      o.rKnee = Math.sin(time * 1.5 + 1.2) * 0.14 * a; // legs dangle over the edge
      o.headX = Math.sin(time * 0.6) * 0.03;
      o.spineX = Math.sin(time * 1.7) * 0.012;
    } else if (tg.osc === 'idle') {
      o.spineX = Math.sin(time * 1.8) * 0.02;
      o.lArmX = Math.sin(time * 1.8) * 0.03;
      o.rArmX = -o.lArmX;
    } else if (tg.osc === 'cling') {
      o.spineX = Math.sin(time * 1.6) * 0.015; // breathing, holding on
      o.headX = Math.sin(time * 0.7) * 0.04;
    } else if (tg.osc === 'sway') {
      o.spineZ = Math.sin(time * 2.1) * 0.05;
      o.lKnee = Math.sin(time * 2.6) * 0.12;
      o.rKnee = Math.sin(time * 2.6 + 1) * 0.12;
    }

    // walk cycle: its phase advances only while walking, its weight blends in / out smoothly
    if (tg.osc === 'walk') this.lastRun = tg.run;
    this.walkW += ((tg.osc === 'walk' ? 1 : 0) - this.walkW) * (1 - Math.exp(-10 * dt));
    if (this.walkW > 0.001) {
      const A = lerp(0.5, 0.95, this.lastRun), K = lerp(0.9, 1.5, this.lastRun), w = this.walkW;
      if (tg.osc === 'walk') this.phase += (st.back ? -1 : 1) * dt * (st.hspeed / (this.legLength * A)); // stance-foot speed matches ground speed: no sliding
      const sL = Math.sin(this.phase), sR = Math.sin(this.phase + Math.PI);
      o.lThigh += w * sL * A; o.rThigh += w * sR * A;
      o.lKnee += w * (0.1 + K * Math.max(0, -Math.cos(this.phase)));
      o.rKnee += w * (0.1 + K * Math.max(0, -Math.cos(this.phase + Math.PI)));
      o.lArmX += w * -sL * 0.7 * A; o.rArmX += w * -sR * 0.7 * A;
      o.hipY += w * (-0.03 * (1 - Math.cos(2 * this.phase)) * 0.5 - 0.04 * this.lastRun);
      o.spineX += w * 0.3 * this.lastRun;
    }

    // climb cycle: opposite hand and knee reach up together (the classic wall-crawl), phase follows the climb speed
    if (tg.osc === 'climb') this.climbDir = (tg.climb !== 0 ? Math.sign(tg.climb) : Math.sign(tg.lat)) || 1;
    this.climbW += ((tg.osc === 'climb' ? 1 : 0) - this.climbW) * (1 - Math.exp(-10 * dt));
    if (this.climbW > 0.001) {
      if (tg.osc === 'climb') this.cphase += this.climbDir * dt * (Math.max(Math.abs(tg.climb), Math.abs(tg.lat) * 1.3) * 1.9);
      const a = Math.sin(this.cphase), b = Math.cos(this.cphase), w = this.climbW;
      o.lArmX += w * -0.32 * a; o.rArmX += w * 0.32 * a;
      o.lElbow = w * 0.35 * a; o.rElbow = w * -0.35 * a;         // the reaching arm straightens, the pulling arm bends
      o.lThighZ = w * 0.12 * b; o.rThighZ = w * -0.12 * b;       // knees swing out as they come up
      o.lThigh += w * -0.3 * (-a); o.rThigh += w * -0.3 * a;
      o.lKnee += w * 0.25 * b; o.rKnee += w * -0.25 * b;
      o.spineZ += w * 0.05 * a;
      o.hipY += w * 0.015 * b;
    }

    this.leanS += (((st.state === 'swing' || st.state === 'free') ? clamp(-st.vy * 0.012, -0.25, 0.25) : 0) - this.leanS) * (1 - Math.exp(-8 * dt));
    const c = this.cur;
    return {
      hipY: c.hipY + o.hipY, spineX: c.spineX + o.spineX, spineZ: c.spineZ + o.spineZ, headX: c.headX + o.headX,
      lThigh: c.lThigh + o.lThigh, rThigh: c.rThigh + o.rThigh, lKnee: c.lKnee + o.lKnee, rKnee: c.rKnee + o.rKnee,
      lArmX: c.lArmX + o.lArmX, rArmX: c.rArmX + o.rArmX, lArmZ: c.lArmZ, rArmZ: c.rArmZ, lElbow: c.lElbow + (o.lElbow || 0), rElbow: c.rElbow + (o.rElbow || 0),
      spineY: c.spineY, headY: c.headY, lThighZ: c.lThighZ + (o.lThighZ || 0), rThighZ: c.rThighZ + (o.rThighZ || 0),
      lean: this.leanS,
    };
  }
}
