// Web travel planning (F / "Web-swing there"): instead of one long web straight to the destination, Spider-Gwen chains
// 2-3 swings through anchors that lie along the way (gantries over the street gaps, the masts of the other towers), as
// in a Spider-Man game: sprint, leap, web -> swing -> let go at the end of the arc -> web the next anchor -> ... -> land.
// Pure (no three.js): unit-tested in Node.

/**
 * @param {{anchors:{id:string,kind:string,x:number,y:number,z:number,buildingId?:string}[]}} world
 * @param {{x:number,y:number,z:number}} from    feet position
 * @param {{id:string, center:{x:number,z:number}, roofY:number}} goal
 * @param {{maxHops?:number, minSpacing?:number}} [o]
 * @returns {{id:string, anchor:{x:number,y:number,z:number}}[]} hops in travel order (the goal itself is not included)
 */
export function planHops(world, from, goal, { maxHops = 3, minSpacing = 7 } = {}) {
  const gx = goal.center.x - from.x, gz = goal.center.z - from.z;
  const D = Math.hypot(gx, gz);
  if (D < 12) return []; // a short hop: one web is right
  const ux = gx / D, uz = gz / D;
  const floorY = Math.max(from.y, goal.roofY) + 3; // an anchor must hang above the arc's start and end to swing from
  const pick = (tMin, tMax, latMax) => world.anchors
    .filter((a) => (a.kind === 'gantry' || a.kind === 'mast') && a.buildingId !== goal.id && a.y >= floorY)
    .map((a) => {
      const rx = a.x - from.x, rz = a.z - from.z;
      return { a, t: (rx * ux + rz * uz) / D, lat: Math.abs(rx * uz - rz * ux), d: Math.hypot(rx, rz) };
    })
    .filter((c) => c.t > tMin && c.t < tMax && c.lat < latMax && c.d > 5 && Math.hypot(c.a.x - goal.center.x, c.a.z - goal.center.z) > 5)
    .sort((p, q) => p.t - q.t);

  let cands = pick(0.1, 0.9, Math.max(10, 0.55 * D));
  if (cands.length < 2) cands = pick(0.05, 1.15, Math.max(12, 0.6 * D)); // short trips: a small detour still gives a chain
  const hops = [];
  let last = { x: from.x, z: from.z };
  for (const c of cands) {
    if (hops.length >= maxHops) break;
    if (Math.hypot(c.a.x - last.x, c.a.z - last.z) < minSpacing) continue;
    hops.push({ id: c.a.id, anchor: { x: c.a.x, y: c.a.y, z: c.a.z } });
    last = c.a;
  }
  return hops;
}
