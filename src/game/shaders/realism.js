// GLSL realism patch for the city's MeshStandardMaterials (injected with onBeforeCompile, so the full PBR lighting,
// shadows and fog of three.js are kept and only extended):
//   * SURFACE TEXTURE: procedural albedo (tonal patches + grain) and a bump (cast concrete with floor-slab joints on
//     walls, gravel / asphalt aggregate on roofs and the street), faded out with distance so it never shimmers.
//   * PER-SURFACE MATERIAL: walls stay diffuse concrete; roofs are damp with small puddles; the street is the wettest.
//   * WET SURFACES: upward-facing surfaces (roofs, the street) get a damp sheen everywhere and puddles where a
//     world-space noise field dips: in a puddle the roughness drops to near-mirror and the albedo darkens, so the
//     neon point lights and the moon leave long glossy streaks on the rooftops.
//   * GRIME + HEIGHT FALLOFF: building bases darken towards the street (soot, ambient occlusion) with a slow vertical
//     streaking on walls, which breaks up the flat CG look of large facades.
//   * GLASS FRESNEL: walls pick up a faint sky-coloured reflection at grazing angles (Schlick), as glass and wet
//     concrete do at night.
//   * STREET BOUNCE: a warm glow at the foot of walls, as if lit by street lamps below.
// It chains with any onBeforeCompile the material already has (e.g. the procedural window grid).

const COMMON = /* glsl */`
varying vec3 vRWPos;
varying vec3 vRWNrm;
`;

const VERT_INJECT = /* glsl */`
{
  vec4 rw = vec4(transformed, 1.0);
  vec3 rn = objectNormal;
  #ifdef USE_INSTANCING
    rw = instanceMatrix * rw;
    rn = mat3(instanceMatrix) * rn;
  #endif
  rw = modelMatrix * rw;
  vRWPos = rw.xyz;
  vRWNrm = normalize(mat3(modelMatrix) * rn);
}
`;

const FRAG_FUNCS = /* glsl */`
uniform float uRGround;
uniform float uRWet;
float rPuddle;   // set in the surface block, read by the bump block (puddles are flat)
float rKind;     // 0 = wall, 1 = roof, 2 = street
float rPx;       // metres per pixel at this fragment
float rHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float rNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rHash(i), rHash(i + vec2(1, 0)), f.x), mix(rHash(i + vec2(0, 1)), rHash(i + vec2(1, 1)), f.x), f.y);
}
float rFbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * rNoise(p); p = p * 2.07 + 5.3; a *= 0.5; } return s; }
// planar texture coordinates: walls use (horizontal, height), tops use (x, z)
vec2 rUV(vec3 wp, vec3 wn) {
  vec3 an = abs(wn);
  if (an.y > 0.6) return wp.xz;
  return vec2(an.x > an.z ? wp.z : wp.x, wp.y);
}
// height fields for the bump: cast concrete with floor-slab joints on walls, gravel / asphalt aggregate on tops
float rHeight(vec2 uv, float kind) {
  if (kind < 0.5) {
    float joint = 1.0 - smoothstep(0.015, 0.05, abs(fract(uv.y / 3.4) - 0.5) - 0.45);
    return rNoise(uv * 6.0) * 0.5 + rNoise(uv * 21.0) * 0.3 - joint * 0.9;
  }
  return rNoise(uv * 11.0) * 0.55 + rNoise(uv * 37.0) * 0.45;
}
`;

// runs after roughness + metalness are known, before lighting
const FRAG_SURFACE = /* glsl */`
{
  vec3 wn = normalize(vRWNrm);
  float upF = smoothstep(0.7, 0.95, wn.y);
  float wall = 1.0 - smoothstep(0.3, 0.6, abs(wn.y));
  float hgt = vRWPos.y - uRGround;
  float street = upF * (1.0 - smoothstep(0.4, 1.2, hgt));
  rKind = upF > 0.5 ? (street > 0.5 ? 2.0 : 1.0) : 0.0;
  vec2 uv = rUV(vRWPos, wn);
  // metres covered by one pixel: fine detail is faded out before it gets smaller than a pixel, so it can never alias into
  // flickering / glittering speckles as the camera moves (specular anti-aliasing)
  float px = max(length(dFdx(vRWPos)), length(dFdy(vRWPos)));
  float fine9 = 1.0 - smoothstep(0.03, 0.07, px), fine33 = 1.0 - smoothstep(0.008, 0.02, px);
  rPx = px;

  // ---- albedo texture (all surfaces): large tonal patches + fine grain, so no facade is a flat CG colour ----
  float patches = rFbm(uv * 0.18);
  float grain = mix(0.5, rNoise(uv * 9.0), fine9) * 0.6 + mix(0.5, rNoise(uv * 33.0), fine33) * 0.4;
  diffuseColor.rgb *= 0.82 + 0.3 * patches;
  diffuseColor.rgb *= mix(1.0, 0.86 + 0.24 * grain, mix(0.6, 1.0, upF)); // aggregate shows most on roofs + street

  // ---- per-surface roughness: concrete stays diffuse, only flat tops get wet -----------------------------
  roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.72 + 0.2 * grain), wall); // walls never turn glossy
  float pn = rFbm(vRWPos.xz * 0.32);
  float lo = mix(0.58, 0.48, street), hi = mix(0.66, 0.60, street);   // street: bigger puddles than roofs
  float puddle = smoothstep(lo, hi, pn) * upF * uRWet;
  float damp = upF * uRWet * mix(0.35, 0.6, street);
  roughnessFactor = mix(roughnessFactor, mix(0.55, 0.38, street) + 0.15 * grain, damp);
  // puddles stay glossy but never a perfect mirror: a near-mirror puddle turns the moon into a tiny, blinding highlight that
  // flashes on and off between the buildings as the camera moves (read as a blinking light)
  roughnessFactor = mix(roughnessFactor, mix(0.30, 0.26, street), puddle);
  roughnessFactor = max(roughnessFactor, clamp(px * 2.5, 0.0, 0.55) * upF); // far wet surfaces reflect a little softer: no sparkle
  metalnessFactor = mix(metalnessFactor, 0.0, puddle);
  diffuseColor.rgb *= 1.0 - 0.45 * puddle - 0.15 * damp;               // water darkens what it soaks
  rPuddle = puddle;

  // ---- grime: soot towards the street, rain streaks running down the walls ----------------------------------
  float base = mix(0.55, 1.0, smoothstep(0.0, 9.0, hgt));
  float streak = rNoise(vec2(uv.x * 1.6, uv.y * 0.05)) * (0.6 + 0.4 * rNoise(vec2(uv.x * 7.0, uv.y * 0.3)));
  diffuseColor.rgb *= mix(1.0, base * (0.8 + 0.28 * streak), wall);
}
`;

// runs right after the normal is known: a procedural bump (finite differences of rHeight), faded with distance
const FRAG_BUMP = /* glsl */`
{
  vec3 wn = normalize(vRWNrm);
  vec2 uv = rUV(vRWPos, wn);
  float dist = length(cameraPosition - vRWPos);
  float k = (rKind < 0.5 ? 0.010 : 0.005) * (1.0 - rPuddle) * (1.0 - smoothstep(14.0, 40.0, dist)) * (1.0 - smoothstep(0.01, 0.03, rPx));
  if (k > 0.0) {
    float e = 0.02;
    float h0 = rHeight(uv, rKind);
    vec2 g = vec2(rHeight(uv + vec2(e, 0.0), rKind) - h0, rHeight(uv + vec2(0.0, e), rKind) - h0) / e;
    vec3 an = abs(wn);
    vec3 T = an.y > 0.6 ? vec3(1.0, 0.0, 0.0) : (an.x > an.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
    vec3 B = an.y > 0.6 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
    vec3 pw = T * g.x + B * g.y;
    pw -= wn * dot(pw, wn);
    normal = normalize(normal - k * (mat3(viewMatrix) * pw));
  }
}
`;

// runs after the emissive is known (injected just before the lighting chunk, so it survives other emissive patches)
const FRAG_EMISSIVE = /* glsl */`
{
  vec3 wn = normalize(vRWNrm);
  vec3 vd = normalize(cameraPosition - vRWPos);
  float wall = 1.0 - smoothstep(0.3, 0.6, abs(wn.y));
  float fres = pow(1.0 - clamp(dot(wn, vd), 0.0, 1.0), 5.0);
  // grazing reflection of the real night sky: sodium haze low, dark blue-grey high
  vec3 skyRefl = mix(vec3(0.55, 0.62, 0.72), vec3(0.20, 0.36, 0.72), clamp(reflect(-vd, wn).y, 0.0, 1.0)); // daytime sky
  totalEmissiveRadiance += skyRefl * fres * wall * 0.25;
  // street-lamp spill at the foot of the walls, in pools rather than an even band
  float hgt = vRWPos.y - uRGround;
  float pools = 0.35 + 0.65 * smoothstep(0.2, 0.9, 0.5 + 0.5 * sin(vRWPos.x * 0.21) * sin(vRWPos.z * 0.19 + 1.3));
  totalEmissiveRadiance += vec3(1.0, 0.58, 0.28) * 0.0 * pools * wall * (1.0 - smoothstep(0.0, 7.0, hgt));
}
`;

/**
 * Patch a MeshStandardMaterial in place.
 * @param {import('three').MeshStandardMaterial} m
 * @param {{ground:number, wet?:number}} o
 */
export function applyRealism(m, { ground, wet = 1 }) {
  if (!m || !m.isMeshStandardMaterial || m.userData.realism) return false;
  m.userData.realism = true;
  // rough 'metal' city surfaces (some supplied models export concrete as metalness 1) are really dielectric
  if (m.roughness >= 0.6 && m.metalness > 0.2) m.metalness = 0.1;
  const prev = m.onBeforeCompile;
  // three.js keys programs by customProgramCacheKey(), whose default is onBeforeCompile.toString(). Once the wrapper below
  // replaces onBeforeCompile that default would be identical for every patched material, so materials with different
  // earlier patches (e.g. the window grid vs none) would share one program. Key on the ORIGINAL patch's source instead.
  const ownKey = m.customProgramCacheKey !== Object.getPrototypeOf(m).customProgramCacheKey;
  const prevKey = ownKey ? m.customProgramCacheKey.bind(m) : () => (prev ? prev.toString() : '');
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uRGround = { value: ground };
    sh.uniforms.uRWet = { value: wet };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_INJECT}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}\n${FRAG_FUNCS}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${FRAG_SURFACE}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_BUMP}`)
      .replace('#include <lights_physical_fragment>', `${FRAG_EMISSIVE}\n#include <lights_physical_fragment>`); // after any emissive patch
  };
  m.customProgramCacheKey = () => `${prevKey()}|realism2:${wet}`;
  m.needsUpdate = true;
  return true;
}
