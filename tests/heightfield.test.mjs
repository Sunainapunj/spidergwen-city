import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { Heightfield } from '../src/game/heightfield.js';
import { buildOriginalHeightfield as buildHeightfield } from './glbHelper.mjs';

const S = CONFIG.worldScale;
const { hf, used, skipped, cylinders } = buildHeightfield(CONFIG);

test('heavy tree/leaf meshes are excluded from collision, everything else is used', () => {
  const names = skipped.map((m) => m.meshName).sort();
  // 3 leaf instances share mesh "leaves.001"; "tree.001" is the 1M-triangle trunk.
  assert.deepEqual(names, ['leaves.001', 'leaves.001', 'leaves.001', 'tree.001']);
  assert.equal(used.length, 20, 'planes + 3 low-poly trunks');
  assert.ok(used.every((m) => m.tris <= CONFIG.collision.maxTrianglesPerMesh));
});

test('street level is detected at ~0.54 model units', () => {
  const g = hf.estimateGroundLevel();
  assert.ok(Math.abs(g - 0.54 * S) < 0.1, `ground=${g}`);
});

test('portfolio tower footprint and height match the GLB geometry', () => {
  const g = hf.estimateGroundLevel();
  const [tx, tz] = [1.8, 1.8]; // the ORIGINAL city's 'projects' tower (layout.js moved the portfolio buildings since)
  const b = hf.floodStructure(tx * S, tz * S, g);
  assert.ok(b, 'tower found at configured position');
  // model: x[0.9,2.7] z[0.9,2.7], roof at 13.74
  assert.ok(Math.abs(b.minX - 0.9 * S) < 0.15 && Math.abs(b.maxX - 2.7 * S) < 0.15, JSON.stringify(b));
  assert.ok(Math.abs(b.minZ - 0.9 * S) < 0.15 && Math.abs(b.maxZ - 2.7 * S) < 0.15, JSON.stringify(b));
  assert.ok(Math.abs(b.maxHeight - 13.74 * S) < 0.1, `roof=${b.maxHeight}`);
});

test('a street point is not inside a structure', () => {
  const g = hf.estimateGroundLevel();
  assert.equal(hf.floodStructure(1.8 * S, 5.4 * S, g), null);
});

test('tree trunks get cylinder colliders (their raster is sparse branches, with holes)', () => {
  const g = hf.estimateGroundLevel();
  assert.equal(cylinders.length, 3);
  for (const c of cylinders) {
    assert.ok(c.topY > g + 2, `trunk top ${c.topY}`);
    // every cell within the radius is solid and tall, not just the cells the branches happen to cover
    for (let a = 0; a < 16; a++) {
      const x = c.x + Math.cos((a / 16) * 2 * Math.PI) * (c.radius - 0.15);
      const z = c.z + Math.sin((a / 16) * 2 * Math.PI) * (c.radius - 0.15);
      assert.ok(hf.heightAt(x, z) > g + 2, `hole in trunk collider at ${x.toFixed(2)},${z.toFixed(2)}`);
    }
  }
});

test('outside the map is void', () => {
  assert.equal(hf.heightAt(hf.minX - 1, 0), -Infinity);
  assert.equal(hf.heightAt(0, hf.maxZ + 1), -Infinity);
});

test('synthetic: rasterizer keeps the highest surface and ignores vertical triangles', () => {
  const t = new Heightfield({ minX: 0, minZ: 0, maxX: 2, maxZ: 2, cell: 0.1 });
  t.addTriangles([0, 1, 0, 2, 1, 0, 0, 1, 2, 2, 1, 2], [0, 1, 2, 1, 3, 2]); // quad at y=1
  t.addTriangles([0, 3, 0, 2, 3, 0, 0, 3, 2, 2, 3, 2], [0, 1, 2, 1, 3, 2]); // quad at y=3 above it
  t.addTriangles([0, 9, 0, 2, 9, 0, 1, 9, 0], null); // vertical (zero area from above)
  assert.equal(t.heightAt(1, 1), 3);
  assert.equal(t.heightAt(1.0, 0.05), 3);
});
