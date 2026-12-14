import * as THREE from 'three';

// Pooled particle VFX: web-shoot sparks, attach impact (burst + expanding ring), landing dust, token sparkle, speed streaks.
// One THREE.Points draw call (additive, per-particle size / colour / fade in a tiny shader); rings are two pooled sprites.
// Everything is allocation-free per frame. Pool size comes from the quality tier.

const VERT = /* glsl */`
attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
varying float vA; varying vec3 vC;
uniform float uScale;
void main(){
  vA = aAlpha; vC = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.5, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */`
precision mediump float;
varying float vA; varying vec3 vC;
void main(){
  vec2 q = gl_PointCoord - 0.5;
  float d = length(q) * 2.0;
  float a = (1.0 - smoothstep(0.0, 1.0, d)) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vC, a);
}`;

export function createVfx(quality, getHeight) {
  const N = quality.particles;
  const pos = new Float32Array(N * 3), size = new Float32Array(N), alpha = new Float32Array(N), color = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), maxLife = new Float32Array(N), grav = new Float32Array(N), grow = new Float32Array(N), size0 = new Float32Array(N), drag = new Float32Array(N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(color, 3));
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uScale: { value: 400 } }, fog: false });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 30;
  const group = new THREE.Group();
  group.name = 'Vfx';
  group.add(points);
  let cursor = 0;
  const c = new THREE.Color();

  function spawn(x, y, z, vx, vy, vz, hex, sz, lifeT, g = 0, gr = 0, dr = 0) {
    const i = cursor; cursor = (cursor + 1) % N;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
    c.set(hex);
    color[i * 3] = c.r; color[i * 3 + 1] = c.g; color[i * 3 + 2] = c.b;
    life[i] = maxLife[i] = lifeT; size0[i] = sz; size[i] = sz; alpha[i] = 1; grav[i] = g; grow[i] = gr; drag[i] = dr;
  }
  const rnd = () => Math.random() - 0.5;

  // two pooled impact rings
  const ringTex = (() => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(32, 32, 26, 0, Math.PI * 2); g.stroke();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const rings = [0, 1, 2, 3].map(() => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
    s.visible = false; s.renderOrder = 31; group.add(s);
    return { s, t: 0, dur: 0.4, r: 1 };
  });
  let ringI = 0;
  function ring(x, y, z, hex, radius) {
    const r = rings[ringI]; ringI = (ringI + 1) % rings.length;
    r.s.position.set(x, y, z); r.s.material.color.set(hex); r.t = 0; r.dur = 0.45; r.r = radius; r.s.visible = true;
  }

  const api = {
    group,
    /** web fired: a few sparks along the shot direction */
    shoot(p, dir, hex) {
      const n = Math.min(10, N >> 3);
      for (let k = 0; k < n; k++) spawn(p.x, p.y, p.z, dir.x * 6 + rnd() * 3, dir.y * 6 + rnd() * 3, dir.z * 6 + rnd() * 3, hex, 0.18, 0.32 + Math.random() * 0.15, 0, 0, 2);
    },
    /** web stuck: burst + ring at the anchor */
    attach(p, hex) {
      const n = Math.min(22, N >> 2);
      for (let k = 0; k < n; k++) spawn(p.x, p.y, p.z, rnd() * 9, rnd() * 9 + 1, rnd() * 9, hex, 0.22, 0.4 + Math.random() * 0.3, -6, 0, 1.5);
    }, // (no ring sprite: the targets were visual clutter)
    release(p, hex) { for (let k = 0; k < 6; k++) spawn(p.x, p.y, p.z, rnd() * 2, -Math.random() * 2, rnd() * 2, hex, 0.14, 0.4, -4, 0, 1); },
    /** landing dust: a low expanding ring of soft puffs, stronger with impact */
    land(p, impact) {
      const k = Math.min(1, impact / 18), n = Math.round(6 + k * Math.min(16, N >> 3));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, sp = 1.6 + k * 3.4 + Math.random();
        spawn(p.x, p.y + 0.12, p.z, Math.cos(a) * sp, 0.4 + Math.random() * 0.8, Math.sin(a) * sp, 0x8a8580, 0.55 + k * 0.5, 0.55 + Math.random() * 0.3, -0.5, 0.9, 3.2);
      }
    },
    token(p) { for (let k = 0; k < Math.min(18, N >> 3); k++) spawn(p.x, p.y, p.z, rnd() * 7, rnd() * 7 + 2, rnd() * 7, k % 2 ? 0xffd34d : 0xff2d9a, 0.2, 0.55, -5, 0, 1.2); ring(p.x, p.y, p.z, 0xffd34d, 2.2); },
    /** speed streaks: thin trailing sparks behind a fast body (desktop tier only) */
    streak(p, vel2, speed) {
      if (!quality.streaks || speed < 16) return;
      if (Math.random() > 0.55) return;
      const k = 1 / (speed || 1);
      spawn(p.x + rnd() * 1.2, p.y + rnd() * 1.2, p.z + rnd() * 1.2, -vel2.x * k * 2, -vel2.y * k * 2, -vel2.z * k * 2, Math.random() < 0.5 ? 0x16d9f2 : 0xff2d9a, 0.12, 0.35, 0, 0, 0);
    },
    update(dt, viewportHeight) {
      mat.uniforms.uScale.value = viewportHeight * 0.55;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) { alpha[i] = 0; continue; }
        life[i] -= dt;
        const u = Math.max(0, life[i] / maxLife[i]);
        const dk = Math.exp(-drag[i] * dt);
        vel[i * 3] *= dk; vel[i * 3 + 1] = vel[i * 3 + 1] * dk + grav[i] * dt; vel[i * 3 + 2] *= dk;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        alpha[i] = u * u;
        size[i] = size0[i] * (1 + grow[i] * (1 - u));
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.aAlpha.needsUpdate = true; geo.attributes.aSize.needsUpdate = true; geo.attributes.aColor.needsUpdate = true;
      for (const r of rings) {
        if (!r.s.visible) continue;
        r.t += dt;
        const u = r.t / r.dur;
        if (u >= 1) { r.s.visible = false; continue; }
        r.s.scale.setScalar(0.4 + r.r * u);
        r.s.material.opacity = (1 - u) * 0.9;
      }
    },
    dispose() { geo.dispose(); mat.dispose(); ringTex.dispose(); for (const r of rings) r.s.material.dispose(); },
  };
  void getHeight;
  return api;
}
