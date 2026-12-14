// Portfolio buildings: derived from the real city geometry (heightfield), no hand-entered coordinates
// beyond "any point inside the tower" in the config. Pure (no three.js), unit-tested.

import { addRouteStructures } from './routeCity.js';

const EDGE_DIR = { '-z': [0, -1], '+z': [0, 1], '-x': [-1, 0], '+x': [1, 0] };

/**
 * Finds the towers named in CONFIG, stamps a solid anchor mast on each portfolio roof, and computes the
 * home (starting) wall-hang position. MUTATES hf (stamps masts) — call once per heightfield.
 */
export function buildWorld(hf, CONFIG) {
  const S = CONFIG.worldScale;
  const ground = hf.estimateGroundLevel();

  const record = (def) => {
    const b = hf.floodStructure(def.at[0] * S, def.at[1] * S, ground);
    if (!b) throw new Error(`No tower found at model position (${def.at}) for "${def.id}". Check src/config.js.`);
    return {
      ...def,
      bounds: { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ },
      roofY: b.maxHeight,
      center: { x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2 },
      halfSize: Math.min(b.maxX - b.minX, b.maxZ - b.minZ) / 2,
    };
  };

  const buildings = CONFIG.buildings.map(record);
  const home = record({ id: 'home', label: 'HOME', at: CONFIG.start.at });

  // masts after ALL floods, so the extra height can't change what a flood sees
  for (const b of buildings) {
    // a rooftop LED billboard on two steel legs, its face turned towards the start roof. The web anchor (still called
    // `mast` for the rest of the code) is the middle of its top edge; only the two legs are solid.
    const fx = home.center.x - b.center.x, fz = home.center.z - b.center.z, fl = Math.hypot(fx, fz) || 1;
    const ax = -fz / fl, az = fx / fl; // along the board
    const half = Math.min(2.2, b.halfSize - 0.35);
    b.mast = { x: b.center.x, z: b.center.z, radius: 0.18, topY: b.roofY + CONFIG.mastHeight, kind: 'billboard',
      face: { x: fx / fl, z: fz / fl }, along: { x: ax, z: az }, half,
      legs: [[b.center.x + ax * half - (fx / fl) * 0.5, b.center.z + az * half - (fz / fl) * 0.5], [b.center.x - ax * half - (fx / fl) * 0.5, b.center.z - az * half - (fz / fl) * 0.5]] }; // behind the screen
    // legs block walking (0.9 m: above the step height) but stay below her hand, so a web is never clipped by a leg
    for (const [lx, lz] of b.mast.legs) hf.stampCylinder(lx, lz, b.mast.radius, b.roofY + 0.9);
    b.aabb = {
      min: { x: b.bounds.minX, y: ground, z: b.bounds.minZ },
      max: { x: b.bounds.maxX, y: b.mast.topY, z: b.bounds.maxZ },
    };
  }

  // The start: clinging to the outer face `start.wall` of the home tower, `hangBelowRoof` metres under the lip.
  // hang.nx/nz is that face's outward normal; the character faces INTO the wall (heading = atan2(-nx,-nz)).
  const st = CONFIG.start, off = CONFIG.wall.offset;
  const [ex, ez] = EDGE_DIR[st.wall];
  const face = ex !== 0 ? (ex > 0 ? home.bounds.maxX : home.bounds.minX) : (ez > 0 ? home.bounds.maxZ : home.bounds.minZ);
  home.hang = {
    x: ex !== 0 ? face + ex * off : home.center.x,
    z: ez !== 0 ? face + ez * off : home.center.z,
    y: home.roofY - st.hangBelowRoof,
    nx: ex, nz: ez,
    heading: Math.atan2(-ex, -ez),
  };
  home.seat = home.hang; // the intro camera path is keyed on this point

  const byId = Object.fromEntries(buildings.map((b) => [b.id, b]));
  // Marked web anchors (aim assist snaps to these; the HUD / 3D scene highlights them). Masts first; route poles are added later.
  const anchors = buildings.map((b) => ({ id: `mast:${b.id}`, kind: 'mast', buildingId: b.id, x: b.mast.x, y: b.mast.topY, z: b.mast.z }));
  const world = { ground, buildings, home, byId, anchors };
  addRouteStructures(hf, world, CONFIG);
  return world;
}

/** Where on the roof to touch down: 1.3 m from the (mast at the) centre, on the side you arrive from. */
export function landingPoint(b, from, offset = 1.3) {
  let dx = from.x - b.center.x, dz = from.z - b.center.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  const o = Math.min(offset, b.halfSize - 0.9);
  return { x: b.center.x + dx * o, y: b.roofY, z: b.center.z + dz * o };
}

/** True if nothing solid is between a and b (the last `skipEnd` metres are ignored: the anchor is ON a surface). */
export function lineClear(hf, a, b, skipEnd = 0.6, step = 0.25) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  const n = Math.max(1, Math.floor((len - skipEnd) / step));
  for (let i = 1; i <= n; i++) {
    const t = (i * step) / len;
    const x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t;
    const h = hf.heightAt(x, z);
    if (h > -Infinity && h > y - 0.05) return false;
  }
  return true;
}

/**
 * Chooses a web anchor on building b for a character standing at `from` (feet position).
 * Candidates: the mast top (preferred: it is above everything, so the rope swings), then the four
 * facade points just below the roof lip. Each must be within range, ABOVE the hand, and visible.
 * @returns {{ok:boolean, point?:{x,y,z}, kind?:string, reason?:string}}
 */
export function findAnchor(hf, from, b, cfg) {
  const hand = { x: from.x, y: from.y + cfg.player.hand, z: from.z };
  const cands = [{ kind: 'mast', x: b.mast.x, y: b.mast.topY, z: b.mast.z }];
  const { minX, maxX, minZ, maxZ } = b.bounds;
  const lipY = b.roofY - 1.2, pad = 0.12;
  const cx = Math.min(maxX - 0.5, Math.max(minX + 0.5, from.x));
  const cz = Math.min(maxZ - 0.5, Math.max(minZ + 0.5, from.z));
  cands.push(
    { kind: 'facade', x: cx, y: lipY, z: maxZ + pad },
    { kind: 'facade', x: cx, y: lipY, z: minZ - pad },
    { kind: 'facade', x: maxX + pad, y: lipY, z: cz },
    { kind: 'facade', x: minX - pad, y: lipY, z: cz },
  );
  cands.sort((p, q) => (p.kind === 'mast' ? -1 : q.kind === 'mast' ? 1 : Math.hypot(p.x - hand.x, p.z - hand.z) - Math.hypot(q.x - hand.x, q.z - hand.z)));

  let reason = 'no usable anchor', first = true; // report why the PREFERRED anchor (the mast) failed, not the last fallback
  const fail = (why) => { if (first) { reason = why; first = false; } };
  for (const c of cands) {
    const d = Math.hypot(c.x - hand.x, c.y - hand.y, c.z - hand.z);
    if (d > cfg.swing.maxAnchorDist) { fail('too far'); continue; }
    if (c.y < hand.y + 2) { fail('anchor not above you'); continue; }
    if (!lineClear(hf, hand, c)) { fail('blocked by a building'); continue; }
    return { ok: true, point: { x: c.x, y: c.y, z: c.z }, kind: c.kind };
  }
  return { ok: false, reason };
}

/** Ray vs axis-aligned box (slab method). Returns entry distance t >= 0, or null. */
export function rayAabb(o, d, min, max) {
  let tmin = 0, tmax = Infinity;
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(d[k]) < 1e-12) {
      if (o[k] < min[k] || o[k] > max[k]) return null;
    } else {
      let t1 = (min[k] - o[k]) / d[k], t2 = (max[k] - o[k]) / d[k];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

/** Which building does this world-space ray hit first? (boxes are padded so thin masts are easy to click). */
export function pickBuilding(origin, dir, buildings, pad = 1.0) {
  let best = null;
  for (const b of buildings) {
    const min = { x: b.aabb.min.x - pad, y: b.aabb.min.y, z: b.aabb.min.z - pad };
    const max = { x: b.aabb.max.x + pad, y: b.aabb.max.y + pad, z: b.aabb.max.z + pad };
    const t = rayAabb(origin, dir, min, max);
    if (t !== null && (best === null || t < best.t)) best = { id: b.id, t };
  }
  return best;
}
