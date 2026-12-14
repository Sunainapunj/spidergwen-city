// The traversal route: intermediate buildings, gantries (web anchors held out over the street gaps) and antennae.
// Pure (no three.js): it stamps collision into the heightfield, adds marked anchors to the world, and returns the data
// the renderer (routeDressing.js) draws. Shared by the game and the Node tests, so what you collide with is what you see.

export function addRouteStructures(hf, world, CONFIG) {
  const R = CONFIG.route;
  if (!R) { world.route = { buildings: [], gantries: [], antennae: [] }; return world.route; }
  const ground = world.ground;
  const route = { buildings: [], gantries: [], antennae: [], byId: {} };

  // existing buildings first (flood fill needs the untouched field)
  for (const e of R.existing || []) {
    const b = hf.floodStructure(e.at[0], e.at[1], ground);
    if (!b) throw new Error(`route: no existing building at (${e.at}) for "${e.id}"`);
    const rec = { id: e.id, name: e.name, existing: true, minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, roofY: b.maxHeight, isNew: false };
    route.buildings.push(rec); route.byId[e.id] = rec;
  }
  // new buildings: refuse to build on top of anything that is already there
  for (const d of R.buildings || []) {
    const minX = d.x - d.w / 2, maxX = d.x + d.w / 2, minZ = d.z - d.d / 2, maxZ = d.z + d.d / 2;
    const m = R.clearance ?? 1.6; // keep alleys wide enough to walk through (the player is 0.64 m wide)
    for (let x = minX - m; x <= maxX + m; x += 0.3) for (let z = minZ - m; z <= maxZ + m; z += 0.3) {
      if (hf.heightAt(x, z) > ground + 0.3) throw new Error(`route: new building "${d.id}" is on / too close to existing geometry at (${x.toFixed(1)}, ${z.toFixed(1)}) (needs ${m} m clearance)`);
    }
    const rec = { id: d.id, name: d.name, color: d.color, minX, maxX, minZ, maxZ, roofY: ground + d.h, isNew: true, x: d.x, z: d.z, w: d.w, d: d.d, h: d.h };
    hf.stampBox(minX, maxX, minZ, maxZ, rec.roofY);
    route.buildings.push(rec); route.byId[d.id] = rec;
  }
  // gantries: a solid pole from the roof to the anchor height, a visual arm out to the anchor
  for (const g of R.gantries || []) { // (config has none any more: the poles were removed)
    const street = g.on === 'ground'; // a free-standing pylon rising from the street
    const b = street ? { roofY: ground, minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 } : route.byId[g.on];
    if (!b) throw new Error(`route: gantry "${g.id}" is on unknown building "${g.on}"`);
    const [bx, bz] = g.base, [ax, ay, az] = g.anchor;
    if (street && hf.heightAt(bx, bz) > ground + 0.3) throw new Error(`route: pylon "${g.id}" is not on open street`);
    if (bx < b.minX - 0.01 || bx > b.maxX + 0.01 || bz < b.minZ - 0.01 || bz > b.maxZ + 0.01) throw new Error(`route: gantry "${g.id}" pole is not on the roof of "${g.on}"`);
    const rec = { id: g.id, on: g.on, color: g.color, base: { x: bx, z: bz, y: b.roofY }, anchor: { x: ax, y: ay, z: az }, poleRadius: 0.28 };
    hf.stampCylinder(bx, bz, rec.poleRadius, ay);
    route.gantries.push(rec);
    world.anchors.push({ id: g.id, kind: 'gantry', x: ax, y: ay, z: az });
  }
  // antennae on the small new roofs
  for (const b of route.buildings) {
    if (!R.antennaHeight || !b.isNew || route.gantries.some((g) => g.on === b.id)) continue;
    const topY = b.roofY + R.antennaHeight;
    hf.stampCylinder(b.x, b.z, 0.2, topY);
    const rec = { id: `ant:${b.id}`, on: b.id, color: b.color, x: b.x, z: b.z, baseY: b.roofY, topY };
    route.antennae.push(rec);
    world.anchors.push({ id: rec.id, kind: 'antenna', x: b.x, y: topY, z: b.z });
  }
  // the launch pole on the START roof (the cinematic grabs it; it is also a normal marked web anchor and solid collision)
  if (R.launch) {
    const L = R.launch, h = world.home;
    const [px, pz] = L.pole, [sx, sz] = L.stand;
    const inside = (x, z, m) => x > h.bounds.minX + m && x < h.bounds.maxX - m && z > h.bounds.minZ + m && z < h.bounds.maxZ - m;
    if (!inside(px, pz, 0.6) || !inside(sx, sz, 0.6)) throw new Error('route: launch pole / stand point is not on the start roof');
    const topY = h.roofY + L.poleHeight; // data only: the launch pole itself was removed (nothing is stamped or drawn)
    route.launch = { pole: { x: px, z: pz, baseY: h.roofY, topY }, grab: { x: px, y: h.roofY + L.grabHeight, z: pz }, stand: { x: sx, y: h.roofY, z: sz }, color: L.color,
      heading: Math.atan2(px - sx, pz - sz) };
    h.stand = route.launch.stand; h.standHeading = route.launch.heading;
  }
  world.route = route;
  return route;
}
