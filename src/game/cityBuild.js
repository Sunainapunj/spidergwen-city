// Builds the playable city data in one place, for the browser AND the Node tests (same code path):
//   1. rasterise the original geometry,  2. find the structures and plan the height retarget (cityLayout.js),
//   3. re-proportion the colliders (and report per-vertex dy / new V so the caller can update the visual
//   geometry identically),  4. rasterise again with the street-level apron.
import { buildCollisionField } from './colliders.js';
import { listStructures, planRetarget, compressTowers } from './cityLayout.js';

/**
 * @param {Array<{name:string,positions:Float32Array,normals?:Float32Array|null,uv?:Float32Array|null,indices:any,tris:number,origin:number[]}>} meshes
 *   positions are WORLD space and are modified in place (heights); `uv` (if given) is modified; a `dy` array is attached to each mesh.
 */
export function buildCityCollision(meshes, CONFIG) {
  const S = CONFIG.worldScale;
  const probe = buildCollisionField(meshes, { ...CONFIG.collision, apron: 0 });
  const ground = probe.hf.estimateGroundLevel();
  const structures = listStructures(probe.hf, ground);
  const plan = planRetarget(structures, ground, {
    S,
    home: CONFIG.start.at,
    portfolio: CONFIG.buildings.map((b) => b.at),
    lower: CONFIG.layout.lower,
    otherCap: CONFIG.layout.otherCap,
    portfolioRatio: CONFIG.layout.portfolioRatio,
  });
  let changed = 0;
  for (const m of meshes) {
    if (!m.positions) continue;
    const r = compressTowers(m.positions, m.normals || null, m.uv || null, plan.specs, ground);
    m.dy = r.dy; m.changedVerts = r.changed; changed += r.changed;
  }
  const field = buildCollisionField(meshes, CONFIG.collision);
  return { ...field, ground, structures, plan, changedVerts: changed };
}
