// City layout adjustment (pure: no three.js). The supplied city has four 39.6 m towers next to a 21.5 m
// start roof. The portfolio design needs the four destination buildings at the START ROOF's height, so
// every destination tower is vertically re-proportioned to the start roof, and any other structure that is
// taller than the start roof (or that stands in the view corridor) is lowered. The GLB file is never edited:
// this runs at load time on the in-memory geometry (and identically in the Node tests).
//
// Method: for every vertex that belongs to a retargeted tower (matched by its XZ footprint) we scale its
// height about the street level, and we shift the V texture coordinate of SIDE faces by the matching amount,
// so the window grid is CROPPED (same window size, fewer floors) instead of squashed.

/** Distinct structures in the heightfield: [{minX,maxX,minZ,maxZ,top}] (top = roof height, absolute y). */
export function listStructures(hf, ground, rise = 0.8) {
  const seen = new Uint8Array(hf.data.length);
  const out = [];
  for (let iz = 0; iz < hf.nz; iz += 2) {
    for (let ix = 0; ix < hf.nx; ix += 2) {
      const k = iz * hf.nx + ix;
      if (seen[k] || !(hf.data[k] > ground + rise)) continue;
      const x = hf.minX + (ix + 0.5) * hf.cell, z = hf.minZ + (iz + 0.5) * hf.cell;
      const s = hf.floodStructure(x, z, ground, rise);
      if (!s) continue;
      const jx0 = Math.floor((s.minX - hf.minX) / hf.cell), jx1 = Math.ceil((s.maxX - hf.minX) / hf.cell);
      const jz0 = Math.floor((s.minZ - hf.minZ) / hf.cell), jz1 = Math.ceil((s.maxZ - hf.minZ) / hf.cell);
      for (let jz = jz0; jz < jz1; jz++) for (let jx = jx0; jx < jx1; jx++) seen[jz * hf.nx + jx] = 1;
      out.push({ minX: s.minX, maxX: s.maxX, minZ: s.minZ, maxZ: s.maxZ, top: s.maxHeight, cells: s.cells });
    }
  }
  return out;
}

const inside = (s, x, z, m = 0) => x >= s.minX - m && x <= s.maxX + m && z >= s.minZ - m && z <= s.maxZ + m;

/**
 * Decide the new roof height of every structure.
 * @param {object[]} structures  from listStructures()
 * @param {number} ground        street level
 * @param {{S:number, home:[number,number], portfolio:[number,number][], lower?:{at:[number,number], ratio:number}[], otherCap:number}} p
 *   positions are in MODEL units (x S = world)
 * @returns {{specs:object[], homeTop:number}}  specs: structures with a `k` (height scale about `ground`), only those that change
 */
export function planRetarget(structures, ground, p) {
  const S = p.S;
  const at = ([x, z]) => structures.find((s) => inside(s, x * S, z * S));
  const home = at(p.home);
  if (!home) throw new Error(`No start building at model position ${p.home}`);
  const homeTop = home.top;
  const homeH = homeTop - ground;
  const specs = [];
  const portfolio = new Set(p.portfolio.map((q) => at(q)).filter(Boolean));
  const lowered = new Map();
  for (const l of p.lower || []) { const s = at(l.at); if (s) lowered.set(s, l.ratio); }
  for (const s of structures) {
    const h = s.top - ground;
    let target = h;
    if (portfolio.has(s)) target = homeH * (p.portfolioRatio ?? 1); // the four destinations tower over the start roof
    else if (lowered.has(s)) target = Math.min(h, homeH * lowered.get(s));
    else if (h > homeH + 0.05) target = homeH * p.otherCap; // anything taller than the start roof is toned down
    if (Math.abs(target - h) > 0.02) specs.push({ ...s, k: target / h, newTop: ground + target });
  }
  return { specs, homeTop };
}

/**
 * Apply the retarget to ONE vertex set, in place.
 * @param {Float32Array} pos world-space xyz (modified: y)
 * @param {Float32Array|null} nrm normals (same vertex order) or null
 * @param {Float32Array|null} uv  texcoords or null (modified: v of side faces)
 * @param {object[]} specs from planRetarget
 * @param {number} ground
 * @returns {{dy:Float32Array, changed:number}} per-vertex world dy (so callers can write back in local space)
 */
export function compressTowers(pos, nrm, uv, specs, ground) {
  const n = pos.length / 3;
  const dy = new Float32Array(n);
  // V slope per spec: regress v on y over that spec's side-face vertices
  const acc = specs.map(() => ({ n: 0, sy: 0, sv: 0, syy: 0, syv: 0 }));
  const owner = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], z = pos[i * 3 + 2];
    for (let k = 0; k < specs.length; k++) {
      if (inside(specs[k], x, z, 0.06)) { owner[i] = k; break; }
    }
    if (owner[i] < 0 || !uv || !nrm) continue;
    if (Math.abs(nrm[i * 3 + 1]) > 0.5) continue; // roof / floor faces: no V shift
    const a = acc[owner[i]], y = pos[i * 3 + 1], v = uv[i * 2 + 1];
    a.n++; a.sy += y; a.sv += v; a.syy += y * y; a.syv += y * v;
  }
  const slope = acc.map((a) => {
    const d = a.n * a.syy - a.sy * a.sy;
    return a.n > 3 && Math.abs(d) > 1e-9 ? (a.n * a.syv - a.sy * a.sv) / d : 0;
  });
  let changed = 0;
  for (let i = 0; i < n; i++) {
    const k = owner[i];
    if (k < 0) continue;
    const y = pos[i * 3 + 1];
    if (y <= ground + 1e-4) continue;
    const y2 = ground + (y - ground) * specs[k].k;
    dy[i] = y2 - y;
    pos[i * 3 + 1] = y2;
    changed++;
    if (uv && nrm && Math.abs(nrm[i * 3 + 1]) <= 0.5) uv[i * 2 + 1] += slope[k] * (y2 - y);
  }
  return { dy, changed };
}
