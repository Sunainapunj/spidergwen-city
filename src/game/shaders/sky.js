import * as THREE from 'three';

// Procedural DAYTIME sky (GLSL): clear blue, a bright sun and fair-weather cumulus. Drawn on a camera-centred
// sphere, so everything is a function of view direction:
//   * a deep blue-charcoal zenith fading to a neutral haze, with a warm sodium skyglow hugging the skyline
//   * a broken overcast cloud layer with billow texture: undersides lit by the city, edges silvered by the moon
//   * only the brightest stars (light pollution hides the rest)
//   * the moon: limb-darkened disc with maria and craters, kept below the bloom knee so its detail survives
const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // at the far plane: never clips the city
}`;

const FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform float uTime;
uniform vec3 uMoonDir; // used as the SUN direction (daytime)

float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.02 + 17.1; a *= 0.5; } return s; }

void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  float up = max(y, 0.0);
  vec3 sd = normalize(uMoonDir);
  float ca = max(dot(d, sd), 0.0);

  // ---- clear summer sky: deep blue overhead, pale hazy blue at the horizon ------------------------------------
  vec3 zenith = vec3(0.06, 0.22, 0.68);
  vec3 horizon = vec3(0.46, 0.64, 0.90);
  vec3 col = mix(horizon, zenith, pow(smoothstep(0.0, 0.8, up), 0.5));
  col += vec3(1.0, 0.92, 0.78) * (pow(ca, 8.0) * 0.35 + pow(ca, 64.0) * 0.5); // warm forward glow around the sun

  // ---- sun: a bright disc (blooms) ---------------------------------------------------------------------------
  float sun = smoothstep(0.9993, 0.9997, ca);
  col += vec3(1.0, 0.96, 0.88) * sun * 14.0;

  // ---- fair-weather cumulus: white tops, soft grey undersides, drifting slowly ---------------------------------
  vec2 cuv = d.xz / (up + 0.12);
  float drift = uTime * 0.006;
  float cn = fbm(cuv * 0.55 + vec2(drift, drift * 0.4));
  float detail = fbm(cuv * 2.4 + cn * 1.6 - drift * 2.0);
  float cover = smoothstep(0.50, 0.78, cn + (detail - 0.5) * 0.35);
  float cloud = cover * smoothstep(0.02, 0.16, up);
  vec3 cloudCol = mix(vec3(0.62, 0.66, 0.72), vec3(0.98, 0.98, 0.97), smoothstep(0.3, 0.8, detail));
  cloudCol += vec3(1.0, 0.92, 0.8) * pow(ca, 6.0) * 0.3;                // sun-lit edges
  col = mix(col, cloudCol, cloud * 0.9);

  // below the horizon: bright haze over the far city
  if (y < 0.0) col = mix(horizon, vec3(0.50, 0.55, 0.60), smoothstep(0.0, 0.3, -y));

  gl_FragColor = vec4(col, 1.0);
}`;

/** Camera-centred sky sphere. Call update(time, cameraPosition) every frame. */
export function createSky({ radius = 520, moonDir = new THREE.Vector3(-0.55, 0.32, 0.77) } = {}) {
  const geo = new THREE.SphereGeometry(radius, 48, 32);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uMoonDir: { value: moonDir.clone().normalize() } },
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return {
    mesh,
    update(time, camPos) { mat.uniforms.uTime.value = time; mesh.position.copy(camPos); },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

/**
 * A small night-city scene used ONLY to build the image-based lighting (PMREM) environment, so glossy and wet
 * surfaces reflect a dark sky, the moon and neon signs instead of a bright studio room.
 */
export function createNightEnvScene() {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; void main(){
      vec3 d = normalize(vD); float up = max(d.y, 0.0);
      vec3 c = mix(vec3(0.11, 0.07, 0.05), vec3(0.016, 0.018, 0.025), smoothstep(0.0, 0.35, up));
      c = mix(c, vec3(0.006, 0.008, 0.013), smoothstep(0.3, 0.9, up));
      if (d.y < 0.0) c = vec3(0.03, 0.022, 0.018);
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  env.add(dome);
  const glow = (hex, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.0, 16, 12), glow(0xe8ecf4, 3));
  moon.position.set(-0.55, 0.3, 0.78).multiplyScalar(40);
  env.add(moon);
  // what a city really reflects at night: rows of warm tungsten windows, sodium street light low down, a few
  // cool-white LED offices, and only the odd small coloured sign
  const cols = [0xffc58a, 0xffb36b, 0xdfe6f2, 0xffc58a, 0xff9a48, 0xffd2a0, 0xdfe6f2, 0xc8544a];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.3 * Math.sin(i * 2.3);
    const c = cols[i % cols.length];
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(5 + 3 * ((i * 7) % 3), 1.0 + ((i * 5) % 4) * 0.8), glow(c, 0.8 + 0.4 * (i % 3)));
    panel.position.set(Math.cos(a) * 30, 1.5 + ((i * 3) % 8), Math.sin(a) * 30);
    panel.lookAt(0, panel.position.y, 0);
    env.add(panel);
  }
  return env;
}

/** Daytime counterpart of createNightEnvScene: blue sky dome, bright sun, warm grey ground bounce. */
export function createDayEnvScene(sunDir = new THREE.Vector3(-0.42, 0.74, 0.52)) {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vD; void main(){
      vec3 d = normalize(vD); float up = max(d.y, 0.0);
      vec3 c = mix(vec3(0.66, 0.76, 0.88), vec3(0.16, 0.32, 0.70), pow(smoothstep(0.0, 0.8, up), 0.5));
      if (d.y < 0.0) c = mix(vec3(0.42, 0.40, 0.37), vec3(0.26, 0.25, 0.24), smoothstep(0.0, 0.4, -d.y));
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  env.add(dome);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(2.5, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2dc).multiplyScalar(12) }));
  sun.position.copy(sunDir).normalize().multiplyScalar(40);
  env.add(sun);
  return env;
}
