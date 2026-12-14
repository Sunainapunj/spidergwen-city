// Third-person BACK-VIEW camera + cinematic intro. Pure (no three.js / DOM): unit-tested in Node.
//
// A cinematic layer (_cinematic) adds banking, side drift and low angles while swinging. It sits behind the character's heading (on foot) or travel direction
// (swinging), follows with lag, widens the FOV with speed, shakes briefly on impacts, and shortens its
// boom when a building is in the way.
//
// Convention: heading h => forward vector (sin h, cos h). Camera sits at pivot - forward * distance.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const smoothstep = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

/** Is a camera body at (x,y,z) inside, or within `margin` of, solid geometry? */
export function cameraBlocked(hf, x, y, z, margin) {
  const m = margin;
  const probe = (px, pz) => { const h = hf.heightAt(px, pz); return h > -Infinity && y < h + 0.05; };
  return probe(x, z) || probe(x + m, z) || probe(x - m, z) || probe(x, z + m) || probe(x, z - m);
}

/** Largest boom length <= desired that stays clear of geometry (0.15 m steps, exact end tested). */
export function safeBoom(hf, pivot, dir, desired, margin) {
  const step = 0.15;
  let safe = 0;
  for (let t = step; ; t += step) {
    const tt = Math.min(t, desired);
    if (cameraBlocked(hf, pivot.x + dir.x * tt, pivot.y + dir.y * tt, pivot.z + dir.z * tt, margin)) break;
    safe = tt;
    if (tt >= desired) break;
  }
  return safe;
}

export class ChaseCamera {
  constructor(cfg, swingCfg) {
    this.cfg = cfg;
    this.vMax = swingCfg.vMax;
    this.yaw = 0;
    this.pivotY = 0;
    this.p = { ...(cfg.states.walk) }; // current (smoothed) camera parameters; eased towards the active state's values
    this.dist = this.p.distance;
    this.height = this.p.height;
    this.boom = this.p.distance;
    this.fov = this.p.fov;
    this.aspect = 16 / 9;
    this.shake = 0;
    this.time = 0;
    this.manual = false; // mouse / touch look is driving the yaw: the camera no longer auto-follows the heading
    this.pitch = 0.0; // user pitch (rad, + = camera higher / looking down): raises or lowers the boom
    this.pos = { x: 0, y: 0, z: 0 };
    this.look = { x: 0, y: 0, z: 0 };
    // cinematic layer (eased): yaw offset around the character, extra height, boom length multiplier, camera roll
    this.cine = { yaw: 0, h: 0, d: 1, roll: 0 };
  }

  setAspect(a) { this.aspect = a || 16 / 9; }

  /** Vertical FOV that keeps at least `minHorizontalFov` degrees of horizontal view on narrow windows. */
  _fovFor(vfov) {
    const minH = ((this.cfg.minHorizontalFov ?? 0) * Math.PI) / 180;
    if (!minH) return vfov;
    const need = 2 * Math.atan(Math.tan(minH / 2) / this.aspect) * (180 / Math.PI);
    return Math.min(100, Math.max(vfov, need));
  }

  /** Jump straight to the gameplay pose for this target (no smoothing): used after the intro and on respawn. */
  snapTo(tgt, hf) {
    const st = this.cfg.states[tgt.style || 'walk'] || this.cfg.states.walk;
    this.p = { ...st };
    this.yaw = tgt.heading;
    this.pitch = 0;
    this.pivotY = tgt.y + this.cfg.pivotHeight;
    this.dist = st.distance;
    this.height = st.height;
    this.boom = st.distance;
    this.fov = this._fovFor(st.fov);
    this.shake = 0;
    this._place(0, tgt, hf, true);
    return this.pose();
  }

  /** Mouse-look / drag: dx, dy in radians (+dx turns the view right, +dy looks down). Switches to manual yaw. */
  orbit(dx, dy) {
    this.manual = true;
    this.yaw = wrap(this.yaw - dx);
    this.pitch = clamp(this.pitch + dy, -1.0, 1.0);
  }
  /** Hand the yaw back to the automatic back-view follow (respawn, cinematic hand-off). */
  setManual(on) { this.manual = !!on; }

  /** Impulse camera shake (landings). amount ~ 0..1 */
  kick(amount) { this.shake = Math.max(this.shake, amount); }

  pose() { return { position: { ...this.pos }, lookAt: { ...this.look }, fov: this.fov, roll: this.cine.roll }; }

  /**
   * @param {number} dt
   * @param {{x:number,y:number,z:number,heading:number,speed:number,swinging:boolean,style?:string}} tgt
   *   style = key of CONFIG.camera.states (hang, climb, walk, run, air, fall, swing, landing)
   */
  update(dt, tgt, hf) {
    const c = this.cfg;
    this.time += dt;
    const st = c.states[tgt.style || (tgt.swinging ? 'swing' : 'walk')] || c.states.walk;
    // every camera parameter eases towards the active state's value: state changes never cut
    const ks = 1 - Math.exp(-3.2 * dt);
    for (const key of ['distance', 'height', 'fov', 'yawRate', 'lookAhead', 'lookUp']) this.p[key] += (st[key] - this.p[key]) * ks;
    if (!this.manual || tgt.follow) this.yaw = wrap(this.yaw + wrap(tgt.heading - this.yaw) * (1 - Math.exp(-this.p.yawRate * dt)));
    this.pivotY += (tgt.y + c.pivotHeight - this.pivotY) * (1 - Math.exp(-12 * dt));
    this.dist = this.p.distance;
    this.height = this.p.height;
    const speedFrac = tgt.swinging ? clamp(tgt.speed / this.vMax, 0, 1) : 0;
    const wantFov = this._fovFor(this.p.fov + c.fovSwingBoost * speedFrac); // wider as the swing gets faster
    this.fov += (wantFov - this.fov) * (1 - Math.exp(-4 * dt));
    this.shake *= Math.exp(-c.shakeDecay * dt);
    this._cinematic(dt, tgt, speedFrac);
    this._place(dt, tgt, hf, false);
    return this.pose();
  }

  /**
   * Cinematic framing on top of the follow camera, so play feels shot rather than tracked:
   *   swinging -> the camera drifts out to the side of the arc, banks into the turn and drops to a low hero angle with speed
   *   falling  -> it pulls back and rises to show the drop;  on foot it stays exactly behind her
   * Every term eases (never cuts). The sideways drift is off while the user steers the view with the mouse / touch.
   */
  _cinematic(dt, tgt, speedFrac) {
    const vx = tgt.vx || 0, vz = tgt.vz || 0, vy = tgt.vy || 0;
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw); // camera right
    const lat = clamp((vx * rx + vz * rz) / 14, -1, 1); // sideways travel across the view
    const style = tgt.style || 'walk';
    let yaw = 0, h = 0, d = 1, roll = 0;
    if (style === 'swing') {
      // three-quarter shot: the camera swings out opposite the active web so the web line and the arc stay in frame
      yaw = -lat * 0.38 - (tgt.webSide || 0) * 0.32 * (0.5 + 0.5 * speedFrac);
      roll = (-lat * 0.11 - (tgt.webSide || 0) * 0.035) * (0.4 + 0.6 * speedFrac);
      h = -0.9 * speedFrac + clamp(-vy / 20, -0.4, 0.6);
      d = 1 + 0.12 * speedFrac;
    } else if (style === 'fall') {
      h = 0.9; d = 1.12;
    } else if (style === 'air') {
      yaw = -lat * 0.15; d = 1.05;
    }
    if (this.manual && !tgt.follow) yaw = 0;
    const k = 1 - Math.exp(-3.2 * dt), kr = 1 - Math.exp(-4 * dt);
    this.cine.yaw += (yaw - this.cine.yaw) * k;
    this.cine.h += (h - this.cine.h) * k;
    this.cine.d += (d - this.cine.d) * k;
    this.cine.roll += (roll - this.cine.roll) * kr;
  }

  _place(dt, tgt, hf, snap) {
    const c = this.cfg;
    if (snap) this.cine = { yaw: 0, h: 0, d: 1, roll: 0 };
    const cy = this.yaw + this.cine.yaw;
    const fx = Math.sin(cy), fz = Math.cos(cy);
    const lfx = Math.sin(this.yaw), lfz = Math.cos(this.yaw); // look-ahead stays along the travel heading
    const pivot = { x: tgt.x, y: this.pivotY, z: tgt.z };
    // user pitch: tilting down raises the camera over the character, tilting up lowers it (never below the pivot - 1.2 m)
    const dist = this.dist * this.cine.d;
    const hy = Math.max(-1.2, this.height + this.cine.h + Math.sin(this.pitch) * dist * 1.1);
    const ideal = { x: tgt.x - fx * dist * Math.cos(this.pitch * 0.6), y: this.pivotY + hy, z: tgt.z - fz * dist * Math.cos(this.pitch * 0.6) };
    const bx = ideal.x - pivot.x, by = ideal.y - pivot.y, bz = ideal.z - pivot.z;
    const len = Math.hypot(bx, by, bz) || 1;
    const dir = { x: bx / len, y: by / len, z: bz / len };

    const safe = safeBoom(hf, pivot, dir, len, c.wallMargin);
    if (snap || safe < this.boom) this.boom = safe; // snap IN instantly: never show the inside of a wall
    else this.boom += (Math.min(safe, len) - this.boom) * (1 - Math.exp(-6 * dt)); // ease back OUT
    this.boom = Math.min(this.boom, len);
    const want = { x: pivot.x + dir.x * this.boom, y: pivot.y + dir.y * this.boom, z: pivot.z + dir.z * this.boom };

    if (snap) {
      this.pos = want;
    } else {
      // positional lag, but never let the smoothing chord cut through a building corner
      const k = 1 - Math.exp(-c.posRate * dt);
      const sm = { x: lerp(this.pos.x, want.x, k), y: lerp(this.pos.y, want.y, k), z: lerp(this.pos.z, want.z, k) };
      this.pos = cameraBlocked(hf, sm.x, sm.y, sm.z, c.wallMargin * 0.5) ? want : sm;
    }

    // look slightly ahead of the character so the destination stays in frame
    this.look = { x: tgt.x + lfx * this.p.lookAhead, y: this.pivotY + this.p.lookUp - Math.sin(this.pitch) * (this.boom + this.p.lookAhead) * 0.9, z: tgt.z + lfz * this.p.lookAhead };

    if (this.shake > 0.001) {
      const a = this.shake, t = this.time;
      this.pos = {
        x: this.pos.x + Math.sin(t * 47) * a * 0.12,
        y: this.pos.y + Math.sin(t * 61 + 1) * a * 0.10,
        z: this.pos.z + Math.sin(t * 53 + 2) * a * 0.12,
      };
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Cinematic opening: establishing shot -> skyline sweep -> approach -> gameplay camera.
// ---------------------------------------------------------------------------------------------
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), z: f(p0.z, p1.z, p2.z, p3.z) };
}

export class IntroTimeline {
  /**
   * @param {{position:{x,y,z}, lookAt:{x,y,z}, fov:number}} gameplayPose pose the intro must END on
   * @param {{seat:{x,y,z}, cityCenter:{x,y,z}, towers:{x,y,z}[]}} world
   * @param {number} duration seconds
   */
  constructor(gameplayPose, world, duration = 9) {
    this.duration = duration;
    this.t = 0;
    this.done = false;
    const c = world.cityCenter, s = world.seat;
    const avg = world.towers.reduce((a, p) => ({ x: a.x + p.x / world.towers.length, y: a.y + p.y / world.towers.length, z: a.z + p.z / world.towers.length }), { x: 0, y: 0, z: 0 });
    // keyframes: [time fraction, position, lookAt, fov]
    this.keys = [
      { u: 0.0, p: { x: c.x - 85, y: c.y + 85, z: c.z + 80 }, l: { x: c.x, y: c.y + 30, z: c.z }, fov: 46 },
      { u: 0.38, p: { x: c.x + 30, y: c.y + 70, z: c.z + 70 }, l: { x: avg.x, y: avg.y, z: avg.z }, fov: 50 },
      { u: 0.72, p: { x: s.x + 12, y: s.y + 11, z: s.z + 20 }, l: { x: s.x, y: s.y + 3, z: s.z - 8 }, fov: 58 },
      { u: 1.0, p: gameplayPose.position, l: gameplayPose.lookAt, fov: gameplayPose.fov },
    ];
  }

  skip() { this.t = this.duration; this.done = true; return this.pose(); }

  update(dt) {
    this.t = Math.min(this.duration, this.t + dt);
    if (this.t >= this.duration) this.done = true;
    return this.pose();
  }

  /** Camera pose at the current time. */
  pose() {
    const u = this.t / this.duration;
    const K = this.keys;
    let i = 0;
    while (i < K.length - 2 && u > K[i + 1].u) i++;
    const a = K[i], b = K[i + 1];
    const f = smoothstep(clamp((u - a.u) / (b.u - a.u), 0, 1));
    const pre = K[Math.max(0, i - 1)], post = K[Math.min(K.length - 1, i + 2)];
    return {
      position: catmull(pre.p, a.p, b.p, post.p, f),
      lookAt: catmull(pre.l, a.l, b.l, post.l, f),
      fov: lerp(a.fov, b.fov, f),
    };
  }
}
