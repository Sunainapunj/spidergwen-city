import * as THREE from 'three';

// Procedural atmosphere, in two parts:
//   1. THREE.FogExp2 in a realistic night-haze colour (muted warm grey): depth-based, applies to every material.
//   2. A few huge drifting fog SHEETS (horizontal planes, one draw call each, procedural fbm noise in the fragment shader,
//      no textures): they give the layered, volumetric-looking haze between the towers. Each sheet fades out close to the
//      camera (so what is near you stays crisp) and when the camera is level with the sheet (no hard slicing edge).
//      Lit like real urban haze: the low sheets are warmed from below by sodium street light, the high ones are a cool
//      moonlit grey; billowing detail noise breaks up the body so it reads as smoke, not a flat gradient.
// Mobile tier: fewer sheets and fewer noise octaves (see quality.js).

export const FOG_PALETTE = { far: 0xa6bcd6, mid: 0xb8c8da, pink: 0x3a3226, cyan: 0x8a9ab0, black: 0x8f9cab }; // sunny-day haze
// pink / cyan keep their names (uniform slots) but now hold the sodium under-light and the cool moonlit top

const VERT = /* glsl */`
varying vec3 vW;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = (octaves) => /* glsl */`
precision mediump float;
varying vec3 vW;
uniform float uTime, uY, uDensity, uNear, uFar, uSeed, uGround;
uniform vec3 uCam, uCMid, uCFar, uPink, uCyan, uBlack;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < ${octaves}; i++) { s += a * n(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
void main(){
  vec2 p = vW.xz * 0.018 + uSeed;
  vec2 drift = vec2(uTime * 0.012, uTime * 0.007);
  float d1 = fbm(p + drift);
  float d2 = fbm(p * 1.9 - drift * 1.6 + d1 * 1.4);
  float d3 = fbm(p * 5.3 + d2 * 2.2 - drift * 3.0);                       // fine billows: smoke texture
  float dens = smoothstep(0.34, 0.82, mix(d1, d2, 0.6) + (d3 - 0.5) * 0.22);
  float dist = distance(vW.xz, uCam.xz);
  float nearFade = smoothstep(uNear, uFar, dist);           // nothing close to the camera
  float farFade = 1.0 - smoothstep(260.0, 420.0, dist);     // the sheet dissolves before its edge
  float level = smoothstep(0.5, 5.0, abs(uCam.y - uY));      // no hard slice when the camera is level with the sheet
  float a = dens * nearFade * farFade * level * uDensity * 0.8;
  vec3 col = mix(uCMid, uCFar, smoothstep(40.0, 260.0, dist));
  col *= 0.8 + 0.4 * d3;                                                  // lit billow tops, shadowed folds
  col = mix(col, uBlack, smoothstep(0.7, 1.0, dens) * 0.5);
  // lighting: warm sodium from the street below the low sheets, cool moonlit grey on the high ones
  float low = 1.0 - smoothstep(4.0, 30.0, uY - uGround);
  col += uPink * (0.06 + 0.07 * d3) * low;
  col += uCyan * 0.05 * (1.0 - low) * d3;
  gl_FragColor = vec4(col, a);
}`;

/**
 * @param {{scene:THREE.Scene, ground:number, roofY:number, quality:object}} p
 */
export function createFog({ scene, ground, roofY, quality }) {
  scene.fog = new THREE.FogExp2(FOG_PALETTE.far, quality.fogDensity);
  const sheets = [];
  const ys = [ground + 3, roofY - 14, roofY - 6, roofY + 3].slice(0, quality.fogLayers === 2 ? 4 : 4);
  const pick = quality.fogLayers === 2 ? [0, 2] : [0, 1, 2, 3];
  const geo = new THREE.PlaneGeometry(900, 900, 1, 1);
  geo.rotateX(-Math.PI / 2);
  const mats = [];
  pick.forEach((idx, k) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: frag(quality.fogOctaves),
      transparent: true, depthWrite: false, fog: false,
      uniforms: {
        uTime: { value: 0 }, uGround: { value: ground }, uY: { value: ys[idx] }, uDensity: { value: [0.22, 0.16, 0.12, 0.1][idx] }, uNear: { value: [10, 14, 16, 18][idx] }, uFar: { value: [60, 70, 80, 90][idx] }, uSeed: { value: k * 7.3 },
        uCam: { value: new THREE.Vector3() }, uCMid: { value: new THREE.Color(FOG_PALETTE.mid) }, uCFar: { value: new THREE.Color(FOG_PALETTE.far) },
        uPink: { value: new THREE.Color(FOG_PALETTE.pink) }, uCyan: { value: new THREE.Color(FOG_PALETTE.cyan) }, uBlack: { value: new THREE.Color(FOG_PALETTE.black) },
      },
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = ys[idx];
    m.renderOrder = 5 + k;
    m.frustumCulled = false;
    scene.add(m);
    sheets.push(m); mats.push(mat);
  });
  return {
    sheets,
    update(t, cam) {
      for (let i = 0; i < sheets.length; i++) {
        sheets[i].position.x = Math.round(cam.x / 40) * 40; // snap: the noise is world-anchored so the sheet can follow the camera without swimming
        sheets[i].position.z = Math.round(cam.z / 40) * 40;
        mats[i].uniforms.uTime.value = t;
        mats[i].uniforms.uCam.value.copy(cam);
      }
    },
    dispose() { for (const s of sheets) scene.remove(s); geo.dispose(); for (const m of mats) m.dispose(); },
  };
}
