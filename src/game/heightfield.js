// Top-down heightfield used for ground detection AND collision.
//
// Every collidable triangle (already in WORLD space) is rasterized into an XZ grid and each cell
// keeps the HIGHEST surface y that covers it. Cells nothing covers stay at -Infinity and are
// treated as "void / edge of the world" (not walkable).
//
// Why a heightfield instead of mesh raycasts: the supplied city is made of solid box-like
// volumes with no tunnels or overhangs, so a top-surface map is exact for it, costs O(1) per
// query, and has no dependency on three.js (so it is unit-tested in Node).
//
// Limitation: it cannot represent overhangs, bridges or interiors. If you add those later,
// swap this for a BVH (three-mesh-bvh) behind the same heightAt() interface.

export class Heightfield {
  constructor({ minX, minZ, maxX, maxZ, cell = 0.1 }) {
    this.cell = cell;
    this.minX = minX;
    this.minZ = minZ;
    this.nx = Math.max(1, Math.ceil((maxX - minX) / cell));
    this.nz = Math.max(1, Math.ceil((maxZ - minZ) / cell));
    this.maxX = minX + this.nx * cell;
    this.maxZ = minZ + this.nz * cell;
    this.data = new Float32Array(this.nx * this.nz).fill(-Infinity);
  }

  cellIndex(x, z) {
    const ix = Math.floor((x - this.minX) / this.cell);
    const iz = Math.floor((z - this.minZ) / this.cell);
    if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return -1;
    return iz * this.nx + ix;
  }

  /** Highest surface at (x,z), or -Infinity if outside the map / uncovered. */
  heightAt(x, z) {
    const i = this.cellIndex(x, z);
    return i < 0 ? -Infinity : this.data[i];
  }

  /** Rasterize one world-space triangle, keeping the max y per cell. */
  rasterizeTriangle(ax, ay, az, bx, by, bz, cx, cy, cz) {
    const c = this.cell;
    const x0 = (ax - this.minX) / c, x1 = (bx - this.minX) / c, x2 = (cx - this.minX) / c;
    const z0 = (az - this.minZ) / c, z1 = (bz - this.minZ) / c, z2 = (cz - this.minZ) / c;

    const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (Math.abs(d) < 1e-12) return; // vertical / degenerate in top view

    let minIx = Math.floor(Math.min(x0, x1, x2));
    let maxIx = Math.ceil(Math.max(x0, x1, x2));
    let minIz = Math.floor(Math.min(z0, z1, z2));
    let maxIz = Math.ceil(Math.max(z0, z1, z2));
    if (minIx < 0) minIx = 0;
    if (minIz < 0) minIz = 0;
    if (maxIx > this.nx - 1) maxIx = this.nx - 1;
    if (maxIz > this.nz - 1) maxIz = this.nz - 1;
    if (maxIx < minIx || maxIz < minIz) return;

    const EPS = -1e-6;
    for (let iz = minIz; iz <= maxIz; iz++) {
      const pz = iz + 0.5;
      const row = iz * this.nx;
      for (let ix = minIx; ix <= maxIx; ix++) {
        const px = ix + 0.5;
        const l1 = ((z1 - z2) * (px - x2) + (x2 - x1) * (pz - z2)) / d;
        const l2 = ((z2 - z0) * (px - x2) + (x0 - x2) * (pz - z2)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 < EPS || l2 < EPS || l3 < EPS) continue;
        const y = l1 * ay + l2 * by + l3 * cy;
        const k = row + ix;
        if (y > this.data[k]) this.data[k] = y;
      }
    }
  }

  /**
   * Rasterize an indexed (or non-indexed) triangle list.
   * @param {ArrayLike<number>} positions flat xyz in WORLD space
   * @param {ArrayLike<number>|null} indices triangle indices, or null for sequential triples
   */
  addTriangles(positions, indices) {
    const p = positions;
    const triCount = indices ? Math.floor(indices.length / 3) : Math.floor(p.length / 9);
    for (let t = 0; t < triCount; t++) {
      const i0 = indices ? indices[t * 3] : t * 3;
      const i1 = indices ? indices[t * 3 + 1] : t * 3 + 1;
      const i2 = indices ? indices[t * 3 + 2] : t * 3 + 2;
      this.rasterizeTriangle(
        p[i0 * 3], p[i0 * 3 + 1], p[i0 * 3 + 2],
        p[i1 * 3], p[i1 * 3 + 1], p[i1 * 3 + 2],
        p[i2 * 3], p[i2 * 3 + 1], p[i2 * 3 + 2],
      );
    }
  }

  /**
   * Stamp a solid vertical cylinder (centre cx,cz, radius r, top at topY). Used for thin things a
   * top-down triangle raster cannot represent reliably (tree trunks, poles, railings).
   */
  stampCylinder(cx, cz, r, topY) {
    const c = this.cell;
    const minIx = Math.max(0, Math.floor((cx - r - this.minX) / c));
    const maxIx = Math.min(this.nx - 1, Math.floor((cx + r - this.minX) / c));
    const minIz = Math.max(0, Math.floor((cz - r - this.minZ) / c));
    const maxIz = Math.min(this.nz - 1, Math.floor((cz + r - this.minZ) / c));
    const r2 = r * r;
    for (let iz = minIz; iz <= maxIz; iz++) {
      for (let ix = minIx; ix <= maxIx; ix++) {
        const dx = this.minX + (ix + 0.5) * c - cx;
        const dz = this.minZ + (iz + 0.5) * c - cz;
        if (dx * dx + dz * dz > r2) continue;
        const k = iz * this.nx + ix;
        if (topY > this.data[k]) this.data[k] = topY;
      }
    }
  }

  /** Stamp a solid axis-aligned box footprint with its top at topY (never lowers existing surfaces). */
  stampBox(minX, maxX, minZ, maxZ, topY) {
    const c = this.cell;
    const ix0 = Math.max(0, Math.floor((minX - this.minX) / c)), ix1 = Math.min(this.nx - 1, Math.floor((maxX - this.minX) / c));
    const iz0 = Math.max(0, Math.floor((minZ - this.minZ) / c)), iz1 = Math.min(this.nz - 1, Math.floor((maxZ - this.minZ) / c));
    for (let iz = iz0; iz <= iz1; iz++) for (let ix = ix0; ix <= ix1; ix++) {
      const k = iz * this.nx + ix;
      if (topY > this.data[k]) this.data[k] = topY;
    }
  }

  /** Most common surface height = the street/ground level (0.05 m histogram bins). */
  estimateGroundLevel() {
    const bins = new Map();
    for (let i = 0; i < this.data.length; i++) {
      const h = this.data[i];
      if (h === -Infinity) continue;
      const k = Math.round(h / 0.05);
      bins.set(k, (bins.get(k) || 0) + 1);
    }
    let best = 0, bestN = -1;
    for (const [k, n] of bins) if (n > bestN) { best = k; bestN = n; }
    return best * 0.05;
  }

  /**
   * Flood-fill the connected solid structure containing (x,z): every 4-connected cell whose
   * height exceeds groundLevel + rise. Returns its world-space bounds, or null if (x,z) is not
   * inside a structure.
   */
  floodStructure(x, z, groundLevel, rise = 0.8, maxCells = 2_000_000) {
    const start = this.cellIndex(x, z);
    if (start < 0 || !(this.data[start] > groundLevel + rise)) return null;
    const limit = groundLevel + rise;
    const seen = new Uint8Array(this.data.length);
    const stack = [start];
    seen[start] = 1;
    let minIx = Infinity, maxIx = -Infinity, minIz = Infinity, maxIz = -Infinity;
    let maxH = -Infinity, count = 0;
    while (stack.length && count < maxCells) {
      const k = stack.pop();
      count++;
      const ix = k % this.nx, iz = (k - ix) / this.nx;
      if (ix < minIx) minIx = ix;
      if (ix > maxIx) maxIx = ix;
      if (iz < minIz) minIz = iz;
      if (iz > maxIz) maxIz = iz;
      if (this.data[k] > maxH) maxH = this.data[k];
      if (ix > 0) { const n = k - 1; if (!seen[n] && this.data[n] > limit) { seen[n] = 1; stack.push(n); } }
      if (ix < this.nx - 1) { const n = k + 1; if (!seen[n] && this.data[n] > limit) { seen[n] = 1; stack.push(n); } }
      if (iz > 0) { const n = k - this.nx; if (!seen[n] && this.data[n] > limit) { seen[n] = 1; stack.push(n); } }
      if (iz < this.nz - 1) { const n = k + this.nx; if (!seen[n] && this.data[n] > limit) { seen[n] = 1; stack.push(n); } }
    }
    return {
      minX: this.minX + minIx * this.cell,
      maxX: this.minX + (maxIx + 1) * this.cell,
      minZ: this.minZ + minIz * this.cell,
      maxZ: this.minZ + (maxIz + 1) * this.cell,
      maxHeight: maxH,
      cells: count,
    };
  }
}
