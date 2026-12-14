// Character controller. No three.js, no DOM: takes a world-space desired direction, so it knows
// nothing about the camera (that's what keeps camera and character independent).
//
// Collision model: the player is a vertical cylinder (radius r). The footprint is sampled at the
// centre plus a ring of points. A position is walkable when every sample has surface height
// <= feetY + stepHeight. Anything taller is a wall. This gives us, for free:
//   * walls / buildings / tree trunks block you,
//   * curbs up to stepHeight are walked up (and down) smoothly,
//   * ground height under the feet for gravity and landing,
//   * the world edge is solid (uncovered cells are -Infinity).

const TAU = Math.PI * 2;

function wrapAngle(a) {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}

export class PlayerController {
  /**
   * @param {import('./heightfield.js').Heightfield} hf
   * @param {object} cfg CONFIG.player
   */
  constructor(hf, cfg, opts = {}) {
    this.hf = hf;
    this.cfg = cfg;
    // When true, a GROUNDED player treats a drop taller than a step as a wall (can't walk off rooftops).
    this.ledgeGuard = !!opts.ledgeGuard;
    this.x = 0; this.y = 0; this.z = 0;
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.grounded = false;
    this.facing = 0; // radians; 0 = looking towards +Z (model forward), direction = (sin f, cos f)
    this.speed = 0; // horizontal speed, m/s
    this.moving = false;

    const RING = 16;
    this._ring = [];
    for (let i = 0; i < RING; i++) {
      const a = (i / RING) * TAU;
      this._ring.push([Math.cos(a) * cfg.radius, Math.sin(a) * cfg.radius]);
    }
  }

  /**
   * Walkability test. Returns the highest surface height under the footprint, or -Infinity if the
   * footprint is blocked (wall, void, out of bounds) when standing with feet at feetY.
   */
  support(x, z, feetY) {
    const hf = this.hf;
    const limit = feetY + this.cfg.stepHeight;
    let best = hf.heightAt(x, z);
    if (!(best > -Infinity) || best > limit) return -Infinity;
    const ring = this._ring;
    for (let i = 0; i < ring.length; i++) {
      const h = hf.heightAt(x + ring[i][0], z + ring[i][1]);
      if (!(h > -Infinity) || h > limit) return -Infinity;
      if (h > best) best = h;
    }
    return best;
  }

  /** support() plus the optional ledge guard: the player's CENTRE may not cross a ledge. */
  probe(x, z, feetY) {
    const s = this.support(x, z, feetY);
    if (s === -Infinity) return s;
    if (this.ledgeGuard && this.grounded && this.hf.heightAt(x, z) < feetY - this.cfg.stepHeight) return -Infinity;
    return s;
  }

  /**
   * Place the player on the ground at (x,z). Throws if that spot is not standable.
   * @param {number} groundLevel typical street height; the spot must be reachable from it by
   *   walking (so spawning inside a tower is rejected).
   */
  teleport(x, z, facing = this.facing, groundLevel = this.y) {
    const s = this.support(x, z, groundLevel);
    if (!(s > -Infinity)) throw new Error(`Cannot place player at (${x.toFixed(2)}, ${z.toFixed(2)}): not walkable`);
    this.x = x; this.z = z; this.y = s;
    this.vx = this.vy = this.vz = 0;
    this.grounded = true;
    this.facing = facing;
    this.speed = 0;
    return this;
  }

  /**
   * Advance the simulation.
   * @param {number} dt seconds
   * @param {{dirX:number, dirZ:number, run?:boolean, jump?:boolean}} input world-space direction, |dir|<=1
   */
  update(dt, input) {
    const c = this.cfg;
    dt = Math.min(Math.max(dt, 0), 0.05);
    if (dt === 0) return this;

    // ---- target velocity & acceleration --------------------------------------------------
    const dl = Math.hypot(input.dirX, input.dirZ);
    const wantsMove = dl > 0.001;
    const topSpeed = input.run ? c.runSpeed : c.walkSpeed;
    const tx = wantsMove ? (input.dirX / dl) * topSpeed * Math.min(1, dl) : 0;
    const tz = wantsMove ? (input.dirZ / dl) * topSpeed * Math.min(1, dl) : 0;
    if (this.grounded || wantsMove) {
      const k = 1 - Math.exp(-c.accel * (this.grounded ? 1 : c.airControl) * dt);
      this.vx += (tx - this.vx) * k;
      this.vz += (tz - this.vz) * k;
    } else {
      // airborne with no input: momentum is KEPT (a released web swing is a ballistic arc), only light air drag
      const d = Math.exp(-(c.airDrag ?? 0.05) * dt);
      this.vx *= d;
      this.vz *= d;
    }

    // ---- jump ----------------------------------------------------------------------------
    if (this.grounded && input.jump) {
      this.vy = c.jumpSpeed;
      this.grounded = false;
    }

    // ---- horizontal move in small sub-steps (never more than half a cell => no tunnelling) --
    const dx = this.vx * dt, dz = this.vz * dt;
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / (this.hf.cell * 0.5)));
    const sx = dx / n, sz = dz / n;
    for (let i = 0; i < n; i++) {
      let s = this.probe(this.x + sx, this.z + sz, this.y);
      if (s > -Infinity) {
        this.x += sx; this.z += sz;
        this._followGround(s);
        continue;
      }
      // blocked diagonally: try to slide along each axis
      const sX = sx !== 0 ? this.probe(this.x + sx, this.z, this.y) : -Infinity;
      if (sX > -Infinity) {
        this.x += sx; this.vz = 0;
        this._followGround(sX);
        continue;
      }
      const sZ = sz !== 0 ? this.probe(this.x, this.z + sz, this.y) : -Infinity;
      if (sZ > -Infinity) {
        this.z += sz; this.vx = 0;
        this._followGround(sZ);
        continue;
      }
      this.vx = 0; this.vz = 0; // wedged into a corner
      break;
    }

    // ---- vertical -------------------------------------------------------------------------
    if (!this.grounded) {
      this.vy -= c.gravity * dt;
      const prevY = this.y;
      this.y += this.vy * dt;
      // Landing is judged against the footprint as seen from the PREVIOUS height, so a fast fall
      // can never skip past the ground.
      const s = this.support(this.x, this.z, prevY);
      if (s > -Infinity && this.vy <= 0 && this.y <= s) {
        this.y = s;
        this.vy = 0;
        this.grounded = true;
      }
    }

    // ---- facing & bookkeeping --------------------------------------------------------------
    if (wantsMove) {
      const target = Math.atan2(input.dirX, input.dirZ);
      this.facing = wrapAngle(this.facing + wrapAngle(target - this.facing) * (1 - Math.exp(-c.turnRate * dt)));
    }
    this.speed = Math.hypot(this.vx, this.vz);
    this.moving = this.speed > 0.15;
    return this;
  }

  _followGround(s) {
    if (!this.grounded) return;
    if (s < this.y - this.cfg.stepHeight) {
      // walked off a ledge taller than a step: start falling
      this.grounded = false;
      this.vy = 0;
    } else {
      this.y = s; // step up or snap down onto the surface
    }
  }
}

/**
 * Spiral outwards from (x,z) to find the nearest standable cell at street level.
 * Returns {x,z} or null.
 */
export function findNearestFree(controller, x, z, groundLevel, maxRadius = 6, stepSize = 0.2) {
  const probe = (px, pz) => controller.support(px, pz, groundLevel) > -Infinity;
  if (probe(x, z)) return { x, z };
  for (let r = stepSize; r <= maxRadius; r += stepSize) {
    const pts = Math.max(8, Math.round((TAU * r) / stepSize));
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * TAU;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (probe(px, pz)) return { x: px, z: pz };
    }
  }
  return null;
}
