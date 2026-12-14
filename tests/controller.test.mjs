import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { Heightfield } from '../src/game/heightfield.js';
import { PlayerController, findNearestFree } from '../src/game/controller.js';
import { buildOriginalHeightfield as buildHeightfield } from './glbHelper.mjs';

const P = CONFIG.player;
const DT = 1 / 60;

function run(ctrl, seconds, input, dt = DT) {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) ctrl.update(dt, typeof input === 'function' ? input(i) : input);
}

// ---------- synthetic world: flat ground at 0, a 0.3 m curb, a 0.9 m wall, a 3 m ledge -------------
function synthetic() {
  const hf = new Heightfield({ minX: 0, minZ: 0, maxX: 40, maxZ: 20, cell: 0.1 });
  const box = (x0, x1, z0, z1, y) => {
    hf.addTriangles([x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1], [0, 1, 2, 1, 3, 2]);
  };
  box(0, 40, 0, 20, 0); // ground
  box(10, 12, 0, 20, 0.3); // curb: should be walked up
  box(18, 20, 0, 20, 0.9); // wall: should block
  box(28, 40, 0, 20, 3); // raised platform: walking off its west edge = falling
  return hf;
}

test('synthetic: walks up a 0.3 m curb and back down, is stopped by a 0.9 m wall', () => {
  const c = new PlayerController(synthetic(), P).teleport(5, 10, 0, 0);
  let onCurb = 0, offCurbAfter = null;
  for (let i = 0; i < 60 * 8; i++) {
    c.update(DT, { dirX: 1, dirZ: 0, run: false });
    if (c.x > 10.6 && c.x < 11.4) { // fully on the curb (curb is x 10..12, player radius 0.32)
      assert.ok(Math.abs(c.y - 0.3) < 1e-6, `on curb but y=${c.y}`);
      onCurb++;
    }
    if (c.x > 12.8 && offCurbAfter === null) offCurbAfter = c.y; // stepped back down
  }
  assert.ok(onCurb > 10, 'spent time standing on the curb');
  assert.ok(Math.abs(offCurbAfter) < 1e-6, `stepped down again, y=${offCurbAfter}`);
  assert.ok(c.x < 18 - P.radius + 0.12, `blocked by wall, x=${c.x.toFixed(2)}`);
  assert.ok(c.x > 18 - P.radius - 0.4, 'but came right up to it');
  assert.equal(c.grounded, true);
});

test('synthetic: jump apex matches v²/2g and lands back on the ground', () => {
  const c = new PlayerController(synthetic(), P).teleport(3, 10, 0, 0);
  let apex = 0, airborne = 0;
  const d = c;
  for (let i = 0; i < 120; i++) {
    d.update(DT, { dirX: 0, dirZ: 0, jump: i === 0 });
    apex = Math.max(apex, d.y);
    if (!d.grounded) airborne++;
  }
  const expected = (P.jumpSpeed * P.jumpSpeed) / (2 * P.gravity);
  assert.ok(Math.abs(apex - expected) < 0.06, `apex ${apex.toFixed(3)} vs ${expected.toFixed(3)}`);
  assert.ok(Math.abs(airborne * DT - (2 * P.jumpSpeed) / P.gravity) < 0.08, `air time ${airborne * DT}`);
  assert.equal(d.grounded, true);
  assert.ok(Math.abs(d.y) < 1e-6);
});

test('synthetic: walking off a ledge taller than a step makes you fall and land (no falling through)', () => {
  const c = new PlayerController(synthetic(), P).teleport(35, 10, 0, 3);
  assert.ok(Math.abs(c.y - 3) < 1e-6);
  let sawAir = false;
  const d = new PlayerController(synthetic(), P).teleport(29, 10, 0, 3);
  for (let i = 0; i < 240; i++) {
    d.update(DT, { dirX: -1, dirZ: 0, run: true });
    if (!d.grounded) sawAir = true;
  }
  assert.ok(sawAir, 'became airborne off the ledge');
  assert.equal(d.grounded, true);
  assert.ok(Math.abs(d.y - 0) < 1e-6, `landed on ground, y=${d.y}`);
});

test('synthetic: huge frame times cannot tunnel through a thin wall', () => {
  const hf = new Heightfield({ minX: 0, minZ: 0, maxX: 20, maxZ: 20, cell: 0.1 });
  hf.addTriangles([0, 0, 0, 20, 0, 0, 0, 0, 20, 20, 0, 20], [0, 1, 2, 1, 3, 2]);
  // 0.2 m thick, 2 m tall wall at x in [10, 10.2]
  hf.addTriangles([10, 2, 0, 10.2, 2, 0, 10, 2, 20, 10.2, 2, 20], [0, 1, 2, 1, 3, 2]);
  for (const dt of [1 / 144, 1 / 30, 0.05, 0.5]) {
    const c = new PlayerController(hf, P).teleport(5, 10, 0, 0);
    run(c, 6, { dirX: 1, dirZ: 0, run: true }, dt);
    assert.ok(c.x < 10 - P.radius + 0.12, `dt=${dt}: x=${c.x.toFixed(2)} passed the wall`);
  }
});

test('synthetic: velocity smoothing reaches walk/run speed and facing turns toward movement', () => {
  const c = new PlayerController(synthetic(), P).teleport(2, 10, 0, 0);
  run(c, 1, { dirX: 0, dirZ: 1, run: false });
  assert.ok(Math.abs(c.speed - P.walkSpeed) < 0.15, `walk ${c.speed}`);
  run(c, 1, { dirX: 0, dirZ: 1, run: true });
  assert.ok(Math.abs(c.speed - P.runSpeed) < 0.2, `run ${c.speed}`);
  assert.ok(Math.abs(c.facing - 0) < 0.05, `facing +Z = ${c.facing}`);
  run(c, 1, { dirX: 1, dirZ: 0, run: false });
  assert.ok(Math.abs(c.facing - Math.PI / 2) < 0.05, `facing +X = ${c.facing}`);
  run(c, 0.6, { dirX: 0, dirZ: 0 });
  assert.ok(c.speed < 0.2, 'comes to rest');
});

// ---------- the REAL city, built from the shipped GLB -------------------------------------------
const S = CONFIG.worldScale;
const { hf, cylinders } = buildHeightfield(CONFIG);
const ground = hf.estimateGroundLevel();
const [tx, tz] = [1.8, 1.8]; // the ORIGINAL city's 'projects' tower (layout.js moved the portfolio buildings since)
const tower = hf.floodStructure(tx * S, tz * S, ground);
const [spx, spz] = [1.8, 5.4]; // a street cell south of the 'projects' tower

function player() {
  const c = new PlayerController(hf, P);
  const spot = findNearestFree(c, spx * S, spz * S, ground);
  return { c, spot };
}

test('city: configured spawn is valid street-level ground, close to the configured point', () => {
  const { c, spot } = player();
  assert.ok(spot, 'spawn found');
  assert.ok(Math.hypot(spot.x - spx * S, spot.z - spz * S) < 0.5, 'config spawn needed no relocation');
  c.teleport(spot.x, spot.z, Math.PI, ground);
  assert.ok(Math.abs(c.y - ground) < 0.2);
  assert.equal(c.grounded, true);
});

test('city: refuses to spawn inside a building', () => {
  const c = new PlayerController(hf, P);
  const cx = (tower.minX + tower.maxX) / 2, cz = (tower.minZ + tower.maxZ) / 2;
  assert.throws(() => c.teleport(cx, cz, 0, ground), /not walkable/);
  assert.equal(findNearestFree(c, cx, cz, ground, 0.5) === null, true, 'nothing free within 0.5 m of tower centre');
});

test('city: walking into the portfolio tower stops at its wall, never inside', () => {
  const { c, spot } = player();
  const doorX = (tower.minX + tower.maxX) / 2; // line up with the door centre
  for (const dt of [DT, 0.05]) {
    c.teleport(doorX, spot.z, Math.PI, ground);
    run(c, 8, { dirX: 0, dirZ: -1, run: true }, dt);
    assert.ok(c.z >= tower.maxZ + P.radius - 0.12, `z=${c.z.toFixed(2)} wall at ${tower.maxZ.toFixed(2)}`);
    assert.ok(c.z <= tower.maxZ + P.radius + 0.4, 'reached the wall');
    assert.ok(Math.abs(c.y - ground) < 0.2, 'stayed on the street');
  }
});

test('city: sliding along the tower wall works (diagonal input keeps moving along it)', () => {
  const { c, spot } = player();
  c.teleport((tower.minX + tower.maxX) / 2, spot.z, Math.PI, ground);
  const x0 = c.x;
  run(c, 1.5, { dirX: 0, dirZ: -1, run: true }); // reach the wall
  const zWall = c.z;
  run(c, 1.2, { dirX: 0.7, dirZ: -0.7, run: false }); // push into it diagonally
  assert.ok(c.x > x0 + 1.5, `slid along wall: moved ${(c.x - x0).toFixed(2)} m`);
  assert.ok(Math.abs(c.z - zWall) < 0.15, 'stayed against the wall');
});

test('city: jumping cannot get you onto a 41 m tower', () => {
  const { c, spot } = player();
  c.teleport((tower.minX + tower.maxX) / 2, spot.z, Math.PI, ground);
  run(c, 6, (i) => ({ dirX: 0, dirZ: -1, run: true, jump: i % 20 === 0 }));
  assert.ok(c.y < ground + 2.5, `y=${c.y}`);
  assert.ok(c.z >= tower.maxZ + P.radius - 0.12);
});

test('city: tree trunks block movement (cylinder collider)', () => {
  const { c } = player();
  const t = cylinders[0];
  // approach from +z side
  const start = findNearestFree(c, t.x, t.z + 3.5, ground);
  c.teleport(t.x, start.z, Math.PI, ground); // aim straight at the trunk axis
  run(c, 6, { dirX: 0, dirZ: -1, run: false });
  const dist = Math.hypot(c.x - t.x, c.z - t.z);
  assert.ok(dist >= t.radius + P.radius - 0.15, `got ${dist.toFixed(2)} m from trunk axis, should stay >= ${(t.radius + P.radius).toFixed(2)}`);
  assert.ok(dist < t.radius + P.radius + 0.6, 'but walked up to it');
});

test('city: world edge is solid', () => {
  const { c, spot } = player();
  c.teleport(spot.x, spot.z, 0, ground);
  run(c, 30, { dirX: 1, dirZ: 0, run: true });
  assert.ok(c.x < hf.maxX, 'did not leave the map');
  assert.equal(c.grounded, true);
  run(c, 30, { dirX: 0, dirZ: 1, run: true });
  assert.ok(c.z < hf.maxZ);
  assert.ok(Number.isFinite(c.y));
});

test('city: random-walk soak (60 s of random input x 20 seeds): never inside geometry, never NaN', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let run_i = 0; run_i < 20; run_i++) {
    const { c, spot } = player();
    c.teleport(spot.x, spot.z, 0, ground);
    let dx = 0, dz = 0, run_ = false;
    for (let i = 0; i < 3600; i++) {
      if (i % 45 === 0) { const a = rnd() * 6.283; const m = rnd() < 0.15 ? 0 : 1; dx = Math.cos(a) * m; dz = Math.sin(a) * m; run_ = rnd() < 0.5; }
      c.update(DT, { dirX: dx, dirZ: dz, run: run_, jump: rnd() < 0.01 });
      assert.ok(Number.isFinite(c.x + c.y + c.z), 'NaN position');
      const h = hf.heightAt(c.x, c.z);
      assert.ok(h > -Infinity, 'standing on void');
      // feet are never below the surface they stand in (no sinking into geometry)
      assert.ok(c.y + 0.001 >= h - 1e-6 || h - c.y <= P.stepHeight + 1e-6, `inside geometry: y=${c.y} surface=${h}`);
      // Independent footprint check: 37 points at angles the controller does NOT sample, inset by one
      // cell. If a wall could poke into the player between the controller's 16 ring samples, this fails.
      if (i % 5 === 0) {
        for (let a = 0; a < 37; a++) {
          const ang = 0.0873 + (a / 37) * 6.2832;
          const hh = hf.heightAt(c.x + Math.cos(ang) * (P.radius - 0.1), c.z + Math.sin(ang) * (P.radius - 0.1));
          assert.ok(hh <= c.y + P.stepHeight + 1e-6, `wall inside footprint: surface ${hh} vs feet ${c.y}`);
        }
      }
    }
  }
});

test('city: the street in front of the tower is reachable on foot from the spawn (BFS over walkable cells)', () => {
  const { c, spot } = player();
  const step = 0.25;
  const key = (x, z) => `${Math.round(x / step)},${Math.round(z / step)}`;
  const seen = new Set([key(spot.x, spot.z)]);
  const q = [[spot.x, spot.z]];
  let doorReached = false;
  const doorX = (tower.minX + tower.maxX) / 2, doorZ = tower.maxZ;
  while (q.length) {
    const [x, z] = q.pop();
    if (Math.hypot(x - doorX, z - doorZ) <= 2.5) doorReached = true;
    for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + ax * step, nz = z + az * step;
      const k = key(nx, nz);
      if (seen.has(k)) continue;
      if (c.support(nx, nz, ground) > -Infinity) { seen.add(k); q.push([nx, nz]); }
    }
  }
  const area = seen.size * step * step;
  assert.ok(doorReached, 'street in front of the tower reachable');
  assert.ok(area > 300, `reachable walkable area ${area.toFixed(0)} m²`);
  console.log(`# reachable walkable area from spawn: ${area.toFixed(0)} m²`);
});
