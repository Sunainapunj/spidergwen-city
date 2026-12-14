// Wall detection and wall-surface movement. Pure (no three.js / DOM): unit-tested in Node.
//
// The city's collision data is a top-down heightfield, so a "wall" is a cliff in that map: at body altitude y,
// a cell is SOLID when its surface height is above y. Raycasts march horizontally through that solid mask,
// the surface normal comes from the local solid/open pattern around the hit, and the normal is snapped to the
// axis when it is within a few degrees of it (the city is axis-aligned; this removes jitter).

const TAU = Math.PI * 2;
export const wrapAngle = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

export const solidAt = (hf, x, y, z) => hf.heightAt(x, z) > y;

/**
 * Outward (towards open air) horizontal normal of the surface near (x,z) at altitude y.
 * Samples a ring; open samples vote for the direction. Falls back to `fallback` ({x,z}) if undecided.
 */
export function surfaceNormal(hf, x, y, z, fallback, radius = 0.3) {
  let sx = 0, sz = 0, open = 0;
  const N = 24;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU, dx = Math.cos(a), dz = Math.sin(a);
    // two radii: a thin wall / pole still votes correctly
    for (const r of [radius, radius * 1.8]) {
      if (!solidAt(hf, x + dx * r, y, z + dz * r)) { sx += dx; sz += dz; open++; }
    }
  }
  let l = Math.hypot(sx, sz);
  if (open === 0 || l < 1e-3) return { x: fallback.x, z: fallback.z };
  sx /= l; sz /= l;
  if (Math.abs(sx) > 0.94) { sx = Math.sign(sx); sz = 0; } // snap to the city's axes (within ~20 deg)
  else if (Math.abs(sz) > 0.94) { sz = Math.sign(sz); sx = 0; }
  l = Math.hypot(sx, sz);
  return { x: sx / l, z: sz / l };
}

/**
 * March from (ox,oy,oz) along horizontal direction (dx,dz). Returns the first solid hit.
 * @returns {{dist:number, hx:number, hz:number, nx:number, nz:number, top:number}|null}
 *   (hx,hz) is the surface point, (nx,nz) the outward normal, top = surface height of the structure there.
 */
export function castWall(hf, ox, oy, oz, dx, dz, maxDist, step = 0.04) {
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  if (solidAt(hf, ox, oy, oz)) return null; // starting inside geometry: not a valid probe
  for (let d = step; d <= maxDist + 1e-9; d += step) {
    if (!solidAt(hf, ox + dx * d, oy, oz + dz * d)) continue;
    let lo = d - step, hi = d;
    for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; if (solidAt(hf, ox + dx * m, oy, oz + dz * m)) hi = m; else lo = m; }
    const hx = ox + dx * lo, hz = oz + dz * lo; // last open point (just outside the surface)
    const n = surfaceNormal(hf, hx, oy, hz, { x: -dx, z: -dz });
    return { dist: hi, hx, hz, nx: n.x, nz: n.z, top: hf.heightAt(hx + dx * 0.15, hz + dz * 0.15) };
  }
  return null;
}

/**
 * Find a wall in front of a character: a fan of rays around `heading` (forward = (sin h, cos h)).
 * @returns the nearest hit (same shape as castWall, plus angle) or null
 */
export function findWallAhead(hf, x, chestY, z, heading, reach, fanDeg = 70) {
  let best = null;
  for (const deg of [0, -20, 20, -45, 45, -fanDeg, fanDeg]) {
    const h = heading + (deg * Math.PI) / 180;
    const hit = castWall(hf, x, chestY, z, Math.sin(h), Math.cos(h), reach);
    if (hit && (!best || hit.dist < best.dist)) best = { ...hit, angle: h };
  }
  return best;
}

/** Heading that faces INTO a wall whose outward normal is (nx,nz). */
export const headingIntoWall = (nx, nz) => Math.atan2(-nx, -nz);

/** Leftwards tangent for a character facing into a wall (outward normal n). */
export const wallLeft = (nx, nz) => ({ x: -nz, z: nx });

/**
 * One lateral step along a wall, handling corners. Returns the new contact or null if there is no surface to
 * move onto (the wall simply ends: an open gap).
 * @param {{x:number,z:number,nx:number,nz:number}} s current centre position + outward normal
 * @param {number} dl signed lateral distance (positive = character's left)
 * @param {number} y feet altitude;  chest altitude = y + chestH
 * @param {number} off distance kept between the body centre and the surface
 */
export function stepAlongWall(hf, s, dl, y, off, chestH = 1.0) {
  if (Math.abs(dl) < 1e-9) return { x: s.x, z: s.z, nx: s.nx, nz: s.nz, corner: null };
  const cy = y + chestH;
  const L = wallLeft(s.nx, s.nz);
  const mx = L.x * Math.sign(dl), mz = L.z * Math.sign(dl); // direction of travel
  const adl = Math.abs(dl);

  // 1) inside corner: a wall in the direction of travel closer than we are allowed to get
  const ahead = castWall(hf, s.x, cy, s.z, mx, mz, off + adl + 0.05);
  if (ahead && ahead.dist < off + adl) {
    // clamp to the new wall: stand `off` from it
    const x = ahead.hx + ahead.nx * off, z = ahead.hz + ahead.nz * off;
    if (!solidAt(hf, x, cy, z)) return { x, z, nx: ahead.nx, nz: ahead.nz, corner: 'inside' };
    return { x: s.x, z: s.z, nx: s.nx, nz: s.nz, corner: null };
  }

  // 2) normal step: move, then check the wall is still there (cast along -n from the new point)
  const x1 = s.x + mx * adl, z1 = s.z + mz * adl;
  const flat = castWall(hf, x1, cy, z1, -s.nx, -s.nz, off + 0.3);
  if (flat) {
    // follow gentle surface changes (poles, thickness steps) but never jump more than a step
    const x = flat.hx + flat.nx * off, z = flat.hz + flat.nz * off;
    if (!solidAt(hf, x, cy, z)) return { x, z, nx: flat.nx, nz: flat.nz, corner: null };
  }

  // 3) outside corner: the wall ended. Wrap round it: from a point beyond the corner cast back along -travel
  const px = x1 - s.nx * (off + 0.35), pz = z1 - s.nz * (off + 0.35);
  if (!solidAt(hf, px, cy, pz)) {
    const wrap = castWall(hf, px, cy, pz, -mx, -mz, adl + off + 0.8);
    if (wrap && wrap.dist > 0.01) {
      const x = wrap.hx + wrap.nx * off, z = wrap.hz + wrap.nz * off;
      if (!solidAt(hf, x, cy, z) && (wrap.nx * mx + wrap.nz * mz) > 0.5) return { x, z, nx: wrap.nx, nz: wrap.nz, corner: 'outside' };
    }
  }
  return null;
}
