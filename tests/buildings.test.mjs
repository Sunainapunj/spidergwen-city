import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { buildWorld, findAnchor, landingPoint, lineClear, pickBuilding, rayAabb } from '../src/game/buildings.js';
import { PlayerController } from '../src/game/controller.js';
import { buildHeightfield } from './glbHelper.mjs';

const S = CONFIG.worldScale;
const { hf } = buildHeightfield(CONFIG);
const world = buildWorld(hf, CONFIG);
const pc = new PlayerController(hf, CONFIG.player);

test('four portfolio buildings found; all four tower over the start building (layout retarget)', () => {
  assert.deepEqual(world.buildings.map((b) => b.id), ['about', 'projects', 'work', 'contact']);
  for (const b of world.buildings) {
    assert.ok(b.roofY > world.home.roofY + 5, `${b.id} roof ${b.roofY} vs home ${world.home.roofY}`);
    assert.ok(b.halfSize > 1.5, `${b.id} halfSize ${b.halfSize}`);
  }
  assert.equal(new Set(world.buildings.map((b) => b.id)).size, 4);
});

test('each tower has a rooftop billboard: two solid legs, its top edge (the web anchor) above the roof, and no pole', () => {
  for (const b of world.buildings) {
    assert.equal(b.mast.kind, 'billboard');
    for (const [lx, lz] of b.mast.legs) assert.ok(hf.heightAt(lx, lz) >= b.roofY + 0.85, `${b.id}: leg is solid`);
    assert.ok(hf.heightAt(b.mast.x, b.mast.z) < b.roofY + 0.05, `${b.id}: nothing solid at the roof centre (no mast)`);
    assert.ok(b.aabb.max.y >= b.roofY + CONFIG.mastHeight);
  }
});

test('the start is a hang on the home tower wall: just under the lip, wall behind, open air in front', () => {
  const { hang } = world.home;
  assert.ok(Math.abs(hang.y - (world.home.roofY - CONFIG.start.hangBelowRoof)) < 1e-6);
  assert.ok(Math.abs(Math.hypot(hang.nx, hang.nz) - 1) < 1e-9, 'axis-aligned unit normal');
  assert.ok(Math.abs(hang.heading - Math.atan2(-hang.nx, -hang.nz)) < 1e-9, 'faces INTO the wall');
  assert.ok(hf.heightAt(hang.x - hang.nx * 0.7, hang.z - hang.nz * 0.7) > hang.y + 1, 'solid wall behind');
  assert.ok(hf.heightAt(hang.x + hang.nx * 0.6, hang.z + hang.nz * 0.6) < hang.y - 1, 'open air in front');
  assert.equal(world.home.seat, world.home.hang);
});

test('all four buildings are in front of the seat, within +-60 degrees of its heading', () => {
  const { seat } = world.home;
  for (const b of world.buildings) {
    const ang = Math.atan2(b.center.x - seat.x, b.center.z - seat.z); // same convention as heading
    let d = Math.atan2(Math.sin(ang - seat.heading), Math.cos(ang - seat.heading));
    assert.ok(Math.abs(d) < (60 * Math.PI) / 180, `${b.id} is ${((d * 180) / Math.PI).toFixed(0)} deg off the view direction`);
  }
});

test('every building is a valid web target from the home roof and from every other roof', () => {
  const homeRoof = (b) => landingPoint(world.home, { x: b.center.x, z: b.center.z }, 1.3);
  for (const b of world.buildings) {
    const r = findAnchor(hf, homeRoof(b), b, CONFIG);
    assert.ok(r.ok, `home -> ${b.id}: ${r.reason}`);
    assert.equal(r.kind, 'mast');
    assert.ok(Math.abs(r.point.y - (b.roofY + CONFIG.mastHeight)) < 1e-6);
  }
  for (const a of world.buildings) for (const b of world.buildings) {
    if (a === b) continue;
    const r = findAnchor(hf, landingPoint(a, { x: b.center.x, z: b.center.z }), b, CONFIG);
    assert.ok(r.ok, `${a.id} -> ${b.id}: ${r.reason}`);
  }
});

test('billboard anchors sit on the board top edge, between its legs, right above the roof', () => {
  for (const b of world.buildings) {
    const r = findAnchor(hf, landingPoint(world.home, { x: b.center.x, z: b.center.z }, 1.3), b, CONFIG);
    assert.ok(r.ok, `${b.id}: ${r.reason}`);
    assert.ok(Math.abs(r.point.y - (b.roofY + CONFIG.mastHeight)) < 1e-6);
    const [[ax, az], [bx, bz]] = b.mast.legs;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    assert.ok(Math.hypot(r.point.x - mx, r.point.z - mz) < 0.6, `${b.id}: anchor between the legs`);
  }
});

test('anchor detection refuses blocked / too-far / below targets, with a reason', () => {
  // from street level beside a tower, the mast top of a building behind it is hidden
  let blocked = 0, ok = 0;
  const reasons = new Set();
  for (let x = -28; x <= 28; x += 3) for (let z = -28; z <= 28; z += 3) {
    if (!(pc.support(x, z, world.ground) > -Infinity)) continue;
    for (const b of world.buildings) {
      const r = findAnchor(hf, { x, y: world.ground, z }, b, CONFIG);
      if (r.ok) ok++; else { blocked++; reasons.add(r.reason); }
    }
  }
  assert.ok(ok > 100 && blocked > 100, `ok ${ok}, refused ${blocked}`);
  assert.ok(reasons.has('blocked by a building'), [...reasons].join(','));
  // a rope that is far too long is refused
  const far = findAnchor(hf, { x: 500, y: 40, z: 500 }, world.buildings[0], CONFIG);
  assert.equal(far.ok, false);
  assert.equal(far.reason, 'too far');
  // an anchor below you is refused (standing on the 41 m roof, the 23 m home has no usable anchor above)
  const b0 = world.buildings[1];
  const fake = { ...world.home, mast: { x: world.home.center.x, z: world.home.center.z, topY: world.home.roofY + 3 }, bounds: world.home.bounds, roofY: world.home.roofY };
  const below = findAnchor(hf, { x: b0.center.x, y: b0.roofY, z: b0.center.z }, fake, CONFIG);
  assert.equal(below.ok, false);
});

test('lineClear: a wall in the way blocks, open air does not', () => {
  const b = world.buildings[1]; // 'projects' 41 m tower
  const south = { x: b.center.x, y: 10, z: b.bounds.maxZ + 3 };
  const north = { x: b.center.x, y: 10, z: b.bounds.minZ - 3 };
  assert.equal(lineClear(hf, south, north), false, 'through the tower');
  assert.equal(lineClear(hf, { ...south, y: b.roofY - 1 }, { ...north, y: b.roofY - 1 }), false, 'just under the roof');
  assert.equal(lineClear(hf, { ...south, y: b.roofY + 2 }, { ...north, y: b.roofY + 2 }), true, 'over the roof (nothing solid up there but the low billboard legs)');
});

test('landing point is on the roof, on the side you arrive from, clear of the mast', () => {
  for (const b of world.buildings) {
    const from = { x: b.center.x + 30, z: b.center.z + 5 };
    const lp = landingPoint(b, from);
    assert.equal(lp.y, b.roofY);
    assert.ok(lp.x > b.center.x, 'arrival side');
    assert.ok(Math.hypot(lp.x - b.center.x, lp.z - b.center.z) > b.mast.radius + 0.5, 'clear of the mast');
    assert.ok(lp.x > b.bounds.minX + 0.8 && lp.x < b.bounds.maxX - 0.8 && lp.z > b.bounds.minZ + 0.8 && lp.z < b.bounds.maxZ - 0.8, 'well inside the roof');
    assert.ok(pc.support(lp.x, lp.z, b.roofY) > -Infinity, 'standable');
  }
});

test('rayAabb + pickBuilding: clicking a building selects it, empty sky selects nothing', () => {
  assert.equal(rayAabb({ x: 0, y: 0, z: -5 }, { x: 0, y: 0, z: 1 }, { x: -1, y: -1, z: -1 }, { x: 1, y: 1, z: 1 }), 4);
  assert.equal(rayAabb({ x: 0, y: 5, z: -5 }, { x: 0, y: 0, z: 1 }, { x: -1, y: -1, z: -1 }, { x: 1, y: 1, z: 1 }), null);
  const cam = { x: 0, y: 60, z: 70 };
  for (const b of world.buildings) {
    const target = { x: b.center.x, y: b.roofY + 3, z: b.center.z };
    const d = { x: target.x - cam.x, y: target.y - cam.y, z: target.z - cam.z };
    const l = Math.hypot(d.x, d.y, d.z);
    const hit = pickBuilding(cam, { x: d.x / l, y: d.y / l, z: d.z / l }, world.buildings);
    assert.equal(hit && hit.id, b.id);
  }
  assert.equal(pickBuilding(cam, { x: 0, y: 1, z: 0 }, world.buildings), null, 'straight up');
});
