import test from 'node:test';
import assert from 'node:assert/strict';
import { Heightfield } from '../src/game/heightfield.js';
import { castWall, findWallAhead, surfaceNormal, headingIntoWall, stepAlongWall } from '../src/game/wall.js';

// synthetic world: street at 0 and one 20 m tower x[10,16] z[10,16]
function world() {
  const hf = new Heightfield({ minX: 0, minZ: 0, maxX: 30, maxZ: 30, cell: 0.1 });
  const box = (x0, x1, z0, z1, y) => hf.addTriangles([x0, y, z0, x1, y, z0, x0, y, z1, x1, y, z1], [0, 1, 2, 1, 3, 2]);
  box(0, 30, 0, 30, 0);
  box(10, 16, 10, 16, 20);
  return hf;
}

test('castWall: hits a tower face from each side with the correct outward axis-aligned normal', () => {
  const hf = world();
  const cases = [
    { o: [5, 5, 13], d: [1, 0], n: [-1, 0] }, { o: [21, 5, 13], d: [-1, 0], n: [1, 0] },
    { o: [13, 5, 5], d: [0, 1], n: [0, -1] }, { o: [13, 5, 21], d: [0, -1], n: [0, 1] },
  ];
  for (const c of cases) {
    const h = castWall(hf, c.o[0], c.o[1], c.o[2], c.d[0], c.d[1], 20);
    assert.ok(h, JSON.stringify(c));
    assert.equal(Math.round(h.nx), c.n[0]); assert.equal(Math.round(h.nz), c.n[1]);
    assert.ok(Math.abs(h.top - 20) < 0.05, 'reports the roof height above');
  }
  assert.equal(castWall(hf, 5, 25, 13, 1, 0, 20), null, 'above the roof there is no wall');
  assert.equal(castWall(hf, 13, 5, 13, 1, 0, 20), null, 'starting inside is not a valid probe');
});

test('surfaceNormal snaps a slightly diagonal approach to the face axis; findWallAhead finds the wall in a fan', () => {
  const hf = world();
  const n = surfaceNormal(hf, 9.8, 5, 13, { x: 0, z: 0 });
  assert.deepEqual([Math.round(n.x), Math.round(n.z)], [-1, 0]);
  const hit = findWallAhead(hf, 6, 5, 13, Math.atan2(1, 0.4), 6, 70);
  assert.ok(hit && Math.round(hit.nx) === -1);
  assert.ok(Math.abs(Math.sin(headingIntoWall(-1, 0)) - 1) < 1e-9, 'facing into a wall with normal -X means looking +X');
});

test('stepAlongWall: slides along a face, wraps an OUTSIDE corner and keeps the offset to the surface', () => {
  const hf = world();
  const off = 0.42;
  let s = { x: 10 - off, z: 11, nx: -1, nz: 0 };
  let wrapped = false, y = 5;
  for (let i = 0; i < 400; i++) {
    const r = stepAlongWall(hf, s, 0.04, y, off); // lateral step (+ = to the wall's left)
    if (!r || r.blocked) break;
    if (r.corner || r.nx !== s.nx || r.nz !== s.nz) wrapped = true; // normal changed = went round
    s = r.s || r;
    const dist = Math.min(Math.abs(s.x - 10), Math.abs(s.x - 16), Math.abs(s.z - 10), Math.abs(s.z - 16));
    assert.ok(hf.heightAt(s.x, s.z) <= y, 'never inside the tower');
    if (!r.corner) assert.ok(dist < off + 0.25, `kept near the surface: ${dist.toFixed(2)}`);
  }
  assert.ok(wrapped && !(s.nx === -1 && s.nz === 0), `went round corners (13 m of travel = 3 faces), now n=(${s.nx},${s.nz})`);
  assert.ok(Number.isFinite(s.x + s.z));
});
