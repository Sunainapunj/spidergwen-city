// Rope / pendulum PHYSICS for one point mass hanging from up to two webs. Pure: no three.js, no DOM.
//
// Model: gravity + drag + (optional) steering and boost accelerations, semi-implicit Euler at a fixed sub-step, then each
// TAUT rope is enforced as an inextensible, one-sided distance constraint on the HAND point: if the hand is further
// than L from the anchor it is pulled back onto the sphere and the outward radial velocity is removed (the rope can
// go slack but never stretch). Two ropes are solved by iterating the constraints. Nothing here teleports the body by
// more than the constraint error of one sub-step, and no velocity is ever set directly: momentum is only changed by
// forces and by the rope removing radial velocity (which is what makes it a pendulum).
//
// A pure pendulum cannot gain energy. Gaining it is what boost (Shift: accelerate along the current velocity while a
// rope is taut) and reeling are for. Those are explicit game mechanics, not hidden physics.

/**
 * @param {{x:number,y:number,z:number,vx:number,vy:number,vz:number}} b body (mutated); b.y is the FEET
 * @param {Array<{anchor:{x:number,y:number,z:number},L:number,tension?:number}>} ropes attached ropes (L, tension mutated)
 * @param {number} h sub-step (s)
 * @param {object} p {gravity,drag,vMax,handH,steerAccel,boostAccel,boostReel,minRope}
 * @param {{sx?:number,sz?:number,boost?:boolean}} ctl steering direction (world, horizontal) and boost
 */
export function stepBody(b, ropes, h, p, ctl = {}) {
  let ax = 0, ay = -p.gravity, az = 0;
  const taut = ropes.some((r) => r.tension > 0.5);
  if (ctl.sx || ctl.sz) {
    const k = taut ? p.steerAccel : p.steerAccel * 0.55; // less authority when nothing holds you
    ax += ctl.sx * k; az += ctl.sz * k;
  }
  if (ctl.boost && taut) {
    const sp = Math.hypot(b.vx, b.vy, b.vz);
    if (sp > 1) { const k = p.boostAccel / sp; ax += b.vx * k; ay += b.vy * k; az += b.vz * k; }
  }
  b.vx += ax * h; b.vy += ay * h; b.vz += az * h;
  const dr = Math.max(0, 1 - p.drag * h);
  b.vx *= dr; b.vy *= dr; b.vz *= dr;
  const sp = Math.hypot(b.vx, b.vy, b.vz);
  if (sp > p.vMax) { const k = p.vMax / sp; b.vx *= k; b.vy *= k; b.vz *= k; }
  b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;

  for (let it = 0; it < 2; it++) {
    for (const r of ropes) {
      const A = r.anchor;
      const rx = b.x - A.x, ry = b.y + p.handH - A.y, rz = b.z - A.z;
      const d = Math.hypot(rx, ry, rz) || 1e-6;
      if (d > r.L) {
        const nx = rx / d, ny = ry / d, nz = rz / d;
        b.x = A.x + nx * r.L; b.y = A.y + ny * r.L - p.handH; b.z = A.z + nz * r.L;
        const vr = b.vx * nx + b.vy * ny + b.vz * nz;
        if (vr > 0) { b.vx -= nx * vr; b.vy -= ny * vr; b.vz -= nz * vr; }
        r.tension = 1;
      } else {
        r.tension = d > r.L - 0.15 ? 0.6 : 0; // just barely taut / slack
      }
    }
  }
  if (ctl.boost) for (const r of ropes) if (r.tension > 0) r.L = Math.max(p.minRope, r.L - p.boostReel * h);
}
