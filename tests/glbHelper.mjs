// Minimal GLB reader for tests: no three.js. Produces per-mesh world-space triangle data using
// the same rules the browser uses (node TRS -> world, then worldScale).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCollisionField } from '../src/game/colliders.js';
import { buildCityCollision } from '../src/game/cityBuild.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const CITY_GLB = path.resolve(here, '../public/models/city.glb');
export const GWEN_GLB = path.resolve(here, '../public/models/spidergwen.glb');

const CT = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function readGlb(file = CITY_GLB) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  let off = 12, json = null, binStart = 0;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4);
    if (type === 0x4e4f534a) json = JSON.parse(buf.toString('utf8', off + 8, off + 8 + len));
    else if (type === 0x004e4942) binStart = off + 8;
    off += 8 + len;
  }
  return { json, buf, binStart };
}

export function accessor(g, idx) {
  const a = g.json.accessors[idx];
  const bv = g.json.bufferViews[a.bufferView];
  const T = CT[a.componentType], n = NC[a.type];
  const start = g.binStart + (bv.byteOffset || 0) + (a.byteOffset || 0);
  const stride = bv.byteStride || T.BYTES_PER_ELEMENT * n;
  const out = new T(a.count * n);
  const dv = new DataView(g.buf.buffer, g.buf.byteOffset + start);
  for (let i = 0; i < a.count; i++) {
    for (let c = 0; c < n; c++) {
      const o = i * stride + c * T.BYTES_PER_ELEMENT;
      out[i * n + c] = T === Float32Array ? dv.getFloat32(o, true)
        : T === Uint32Array ? dv.getUint32(o, true)
        : T === Uint16Array ? dv.getUint16(o, true) : dv.getUint8(o);
    }
  }
  return out;
}

export function trsToMatrix(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  // column-major 4x4
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
export function mul(a, b) { // a*b, column-major
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  }
  return o;
}

/** All mesh nodes with world-space positions (scaled by worldScale) and triangle counts. */
export function loadWorldMeshes(worldScale = 3, file = CITY_GLB, maxTris = Infinity) {
  const g = readGlb(file);
  const { json } = g;
  const scaleM = trsToMatrix([0, 0, 0], [0, 0, 0, 1], [worldScale, worldScale, worldScale]);
  const out = [];
  const visit = (ni, parent) => {
    const n = json.nodes[ni];
    const local = n.matrix || trsToMatrix(n.translation, n.rotation, n.scale);
    const world = mul(parent, local);
    if (n.mesh !== undefined) {
      const mesh = json.meshes[n.mesh];
      for (const prim of mesh.primitives) {
        const count = prim.indices !== undefined ? json.accessors[prim.indices].count : json.accessors[prim.attributes.POSITION].count;
        if (count / 3 > maxTris) { // too heavy for collision: record it, don't decode it
          out.push({ name: n.name, meshName: mesh.name, positions: null, indices: null, tris: count / 3, origin: [world[12], world[13], world[14]] });
          continue;
        }
        const pos = accessor(g, prim.attributes.POSITION);
        const idx = prim.indices !== undefined ? accessor(g, prim.indices) : null;
        const wp = new Float32Array(pos.length);
        for (let i = 0; i < pos.length; i += 3) {
          const x = pos[i], y = pos[i + 1], z = pos[i + 2];
          wp[i] = world[0] * x + world[4] * y + world[8] * z + world[12];
          wp[i + 1] = world[1] * x + world[5] * y + world[9] * z + world[13];
          wp[i + 2] = world[2] * x + world[6] * y + world[10] * z + world[14];
        }
        const nrmA = prim.attributes.NORMAL !== undefined ? accessor(g, prim.attributes.NORMAL) : null;
        const uvA = prim.attributes.TEXCOORD_0 !== undefined ? accessor(g, prim.attributes.TEXCOORD_0) : null;
        out.push({ name: n.name, meshName: mesh.name, normals: nrmA, uv: uvA, positions: wp, indices: idx, tris: (idx ? idx.length : pos.length / 3) / 3, origin: [world[12], world[13], world[14]] });
      }
    }
    (n.children || []).forEach((c) => visit(c, world));
  };
  const scene = json.scenes[json.scene || 0];
  scene.nodes.forEach((ni) => visit(ni, scaleM));
  return out;
}

/** Build the collision field with the SAME module Game.js uses. */
export function buildHeightfield(CONFIG, worldScale = CONFIG.worldScale) {
  const meshes = loadWorldMeshes(worldScale, CITY_GLB, CONFIG.collision.maxTrianglesPerMesh);
  return buildCityCollision(meshes, CONFIG); // the SAME pipeline as Game.js: retarget heights + street apron
}

/** The untouched city (original heights, no apron): for tests that compare against the source file. */
export function buildOriginalHeightfield(CONFIG, worldScale = CONFIG.worldScale) {
  const meshes = loadWorldMeshes(worldScale, CITY_GLB, CONFIG.collision.maxTrianglesPerMesh);
  return buildCollisionField(meshes, { ...CONFIG.collision, apron: 0 });
}
