// Builds the collision heightfield from a list of world-space meshes.
// Pure (no three.js): Game.js feeds it meshes extracted from the loaded GLTF; the Node tests feed it
// meshes decoded straight from the .glb file. Same code path in both.
import { Heightfield } from './heightfield.js';

/**
 * @typedef {object} ColliderMesh
 * @property {string} name        node name (used for cylinder rules)
 * @property {Float32Array|null} positions  flat xyz in WORLD space, or null if the mesh was too heavy to decode
 * @property {ArrayLike<number>|null} indices
 * @property {number} tris
 * @property {[number,number,number]} origin  world position of the node origin (trunk base)
 */

/**
 * @param {ColliderMesh[]} meshes
 * @param {{cell:number, maxTrianglesPerMesh:number, cylinders:{nameRegex:string, radius:number}[]}} cfg
 */
export function buildCollisionField(meshes, cfg) {
  const used = meshes.filter((m) => m.positions && m.tris <= cfg.maxTrianglesPerMesh);
  const skipped = meshes.filter((m) => !used.includes(m));

  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const m of used) {
    const p = m.positions;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < minX) minX = p[i];
      if (p[i] > maxX) maxX = p[i];
      if (p[i + 2] < minZ) minZ = p[i + 2];
      if (p[i + 2] > maxZ) maxZ = p[i + 2];
    }
  }
  if (!used.length) throw new Error('No collidable meshes found');

  const pad = 1.0 + (cfg.apron || 0);
  const hf = new Heightfield({ minX: minX - pad, minZ: minZ - pad, maxX: maxX + pad, maxZ: maxZ + pad, cell: cfg.cell });
  // Meshes matched by a cylinder rule are represented ONLY by their cylinder: rasterizing their sparse
  // branch tips as well would leave stray one-cell "pillars" around the trunk.
  const rules = (cfg.cylinders || []).map((r) => ({ re: new RegExp(r.nameRegex, 'i'), radius: r.radius }));
  const ruleFor = (m) => rules.find((r) => r.re.test(m.name));
  for (const m of used) if (!ruleFor(m)) hf.addTriangles(m.positions, m.indices);

  const cylinders = [];
  for (const m of used) {
    const rule = ruleFor(m);
    if (!rule) continue;
    let topY = -Infinity;
    for (let i = 1; i < m.positions.length; i += 3) if (m.positions[i] > topY) topY = m.positions[i];
    hf.stampCylinder(m.origin[0], m.origin[2], rule.radius, topY);
    cylinders.push({ name: m.name, x: m.origin[0], z: m.origin[2], radius: rule.radius, topY });
  }

  // street-level apron: every cell nothing covers becomes walkable ground, so nothing can fall into the void.
  // (the outermost ring stays uncovered only beyond `apron` metres: that is the invisible world boundary)
  let groundLevel = null;
  if (cfg.apron) {
    groundLevel = hf.estimateGroundLevel();
    const x0 = minX - cfg.apron, x1 = maxX + cfg.apron, z0 = minZ - cfg.apron, z1 = maxZ + cfg.apron;
    for (let iz = 0; iz < hf.nz; iz++) {
      const z = hf.minZ + (iz + 0.5) * hf.cell;
      if (z < z0 || z > z1) continue;
      for (let ix = 0; ix < hf.nx; ix++) {
        const x = hf.minX + (ix + 0.5) * hf.cell, k = iz * hf.nx + ix;
        if (x >= x0 && x <= x1 && hf.data[k] === -Infinity) hf.data[k] = groundLevel;
      }
    }
  }

  return { hf, used, skipped, cylinders, groundLevel };
}
