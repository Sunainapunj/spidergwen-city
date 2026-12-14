import * as THREE from 'three';
import { mk } from './poseDriver.js';
import { PROFILE } from '../data/content.js';

// Rooftop LED billboards: one on each portfolio tower, replacing the old neon frames, floating labels, light beams and
// anchor masts. Each board stands on two steel legs (the only solid parts, stamped in buildings.js) and faces the start
// roof. The middle of its top edge is the tower's web anchor.
//
// The picture: Spider-Gwen's own 3D model is posed (waving / typing / pointing at a board / on the phone), rendered
// once into an offscreen target, and composited with simple 2D props and the section title on a canvas. Until the model
// has loaded the boards show the title and props only. The panel shader adds an LED dot grid (faded out at a distance,
// so it never shimmers) and a slow scan band.

const W = 1024, H = 512;

const POSE = {
  about: mk({ hipY: 0.9, spineZ: -0.05, headX: -0.05, headY: 0.15, rArmX: -2.55, rArmZ: 0.55, rElbow: -0.7, lArmX: 0.15, lArmZ: -0.35, lElbow: -1.2, lThighZ: 0.08, rThighZ: 0.08 }),
  work: mk({ hipY: 0.1, spineX: 0.2, headX: 0.3, lThigh: -Math.PI / 2, rThigh: -Math.PI / 2, lKnee: Math.PI / 2, rKnee: Math.PI / 2, lArmX: -0.75, rArmX: -0.75, lArmZ: -0.05, rArmZ: 0.05, lElbow: -1.25, rElbow: -1.25 }),
  projects: mk({ hipY: 0.9, spineY: -0.15, headY: -0.45, rArmX: -1.45, rArmZ: 0.75, rElbow: -0.05, lArmX: 0.2, lArmZ: -0.45, lElbow: -1.5, rThighZ: 0.12, lThighZ: 0.04 }),
  contact: mk({ hipY: 0.9, headX: 0.05, headY: 0.25, spineZ: 0.06, lArmX: -1.25, lArmZ: -0.55, lElbow: -2.35, rArmX: -1.0, rArmZ: 0.25, rElbow: -0.7, lThighZ: 0.05, rThighZ: 0.1 }),
};
const YAW = { about: 0.35, work: 0.6, projects: 0.55, contact: 0.3 }; // three-quarter views

const COPY = {
  about: { title: 'ABOUT ME', line: `Hi! I'm ${PROFILE.name.charAt(0)}${PROFILE.name.slice(1).toLowerCase()}`, sub: PROFILE.role },
  work: { title: 'WORK', line: 'Shipping real products', sub: 'Experience & roles' },
  projects: { title: 'PROJECTS', line: 'Case studies', sub: 'Research · design · prototypes' },
  contact: { title: 'CONTACT', line: "Let's talk", sub: 'Email · LinkedIn · résumé' },
};

const VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D map;
uniform float uTime, uBoost;
void main(){
  vec3 c = texture2D(map, vUv).rgb;
  vec2 g = vUv * vec2(256.0, 128.0);
  float px = max(length(fwidth(g)), 1e-4);
  float d = length(fract(g) - 0.5);
  float dots = smoothstep(0.5, 0.3, d) * 1.25 + 0.12;
  float grid = mix(dots, 1.0, smoothstep(0.3, 0.8, px));   // the dot grid fades out before it would alias
  float scan = 0.95 + 0.05 * sin(vUv.y * 9.0 - uTime * 1.6);
  gl_FragColor = vec4(c * grid * scan * uBoost, 1.0);
}`;

function roundRect(x, X, Y, w, h, r) { x.beginPath(); x.roundRect(X, Y, w, h, r); }

/** Draw one board. `gwen` is an offscreen canvas of the posed model (transparent background) or null. */
function drawBoard(ctx, id, color, gwen) {
  const x = ctx, c = new THREE.Color(color);
  const hex = (k, a = 1) => `rgba(${Math.round(c.r * 255 * k)},${Math.round(c.g * 255 * k)},${Math.round(c.b * 255 * k)},${a})`;
  // background: deep gradient in the tower colour with a soft spotlight behind her
  const bg = x.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, hex(0.25)); bg.addColorStop(1, '#0b0d18');
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const spot = x.createRadialGradient(250, 270, 20, 250, 270, 300);
  spot.addColorStop(0, hex(0.9, 0.55)); spot.addColorStop(1, hex(0.2, 0));
  x.fillStyle = spot; x.fillRect(0, 0, W, H);
  // halftone comic dots in the background (a Spider-Verse touch)
  x.fillStyle = 'rgba(255,255,255,0.06)';
  for (let yy = 12; yy < H; yy += 18) for (let xx = (yy / 18) % 2 ? 9 : 0; xx < 520; xx += 18) { x.beginPath(); x.arc(xx, yy, 3.2 * (1 - xx / 560), 0, 7); x.fill(); }

  const ink = '#0d1020', white = '#f6f7ff', acc = hex(1.25);
  // ---- props behind her ----
  if (id === 'projects') { // a pin-board of wireframes / charts she is pointing at
    x.save(); x.translate(318, 70); x.rotate(-0.04); x.scale(1.05, 1.05);
    x.fillStyle = '#f1f3f8'; roundRect(x, 0, 0, 210, 170, 10); x.fill();
    x.fillStyle = acc; x.fillRect(14, 16, 80, 54); x.fillStyle = '#c9cfdc'; x.fillRect(104, 16, 92, 10); x.fillRect(104, 34, 70, 10); x.fillRect(104, 52, 84, 10);
    x.strokeStyle = ink; x.lineWidth = 4; x.beginPath(); x.moveTo(16, 150); x.lineTo(60, 112); x.lineTo(98, 128); x.lineTo(140, 88); x.lineTo(192, 100); x.stroke();
    for (const [px, py] of [[20, 8], [190, 8]]) { x.fillStyle = '#ff3fa4'; x.beginPath(); x.arc(px, py, 7, 0, 7); x.fill(); }
    x.restore();
  }
  if (id === 'contact') { // chat bubbles + envelope floating around her
    x.fillStyle = white; roundRect(x, 340, 70, 150, 64, 20); x.fill();
    x.beginPath(); x.moveTo(360, 130); x.lineTo(350, 160); x.lineTo(388, 132); x.fill();
    x.fillStyle = ink; for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(385 + i * 30, 102, 8, 0, 7); x.fill(); }
    x.save(); x.translate(380, 300); x.rotate(0.12);
    x.fillStyle = white; roundRect(x, 0, 0, 120, 80, 8); x.fill();
    x.strokeStyle = acc; x.lineWidth = 6; x.beginPath(); x.moveTo(6, 8); x.lineTo(60, 48); x.lineTo(114, 8); x.stroke();
    x.restore();
    x.fillStyle = acc; x.font = '800 64px system-ui, sans-serif'; x.fillText('@', 70, 120);
  }
  if (id === 'about') { // speech bubble + sparkles
    x.fillStyle = white; roundRect(x, 300, 58, 196, 70, 22); x.fill();
    x.beginPath(); x.moveTo(330, 124); x.lineTo(316, 156); x.lineTo(362, 126); x.fill();
    x.fillStyle = ink; x.font = '800 40px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('Hello!', 398, 108); x.textAlign = 'left';
    const star = (sx, sy, r) => { x.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, rr = i % 2 ? r * 0.35 : r; x.lineTo(sx + Math.cos(a) * rr, sy + Math.sin(a) * rr); } x.fill(); };
    x.fillStyle = acc; star(90, 110, 22); star(450, 250, 16); star(70, 330, 13);
  }

  // ---- Spider-Gwen ----
  if (gwen) {
    const s = 470 / gwen.height;
    const gw = gwen.width * s, gx = (id === 'projects' ? 200 : 250) - gw / 2;
    x.save(); x.shadowColor = hex(1, 0.9); x.shadowBlur = 28;
    x.drawImage(gwen, gx, H - 470 - 10, gw, 470);
    x.restore();
  } else { // model not loaded yet: a mask emblem as a stand-in
    x.fillStyle = white; x.beginPath(); x.ellipse(250, 250, 90, 115, 0, 0, 7); x.fill();
    x.fillStyle = ink; x.beginPath(); x.ellipse(212, 240, 30, 46, -0.5, 0, 7); x.fill(); x.beginPath(); x.ellipse(288, 240, 30, 46, 0.5, 0, 7); x.fill();
  }

  // ---- props in front of her ----
  if (id === 'work') { // desk, laptop, mug
    x.fillStyle = '#2a2f3d'; x.fillRect(40, 388, 470, 22); x.fillStyle = '#1b1f2a'; x.fillRect(60, 410, 18, 102); x.fillRect(472, 410, 18, 102);
    x.save(); x.translate(300, 388);
    x.fillStyle = '#c9ced8'; x.beginPath(); x.moveTo(-10, 0); x.lineTo(150, 0); x.lineTo(136, -10); x.lineTo(4, -10); x.fill();
    x.fillStyle = '#d7dbe3'; x.beginPath(); x.moveTo(20, -10); x.lineTo(150, -10); x.lineTo(176, -118); x.lineTo(46, -118); x.fill();
    x.fillStyle = acc; x.beginPath(); x.moveTo(30, -16); x.lineTo(142, -16); x.lineTo(164, -110); x.lineTo(52, -110); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.85)'; for (let i = 0; i < 4; i++) x.fillRect(66 + i * 5, -96 + i * 20, 70 - i * 8, 7);
    x.restore();
    x.fillStyle = white; roundRect(x, 92, 346, 40, 44, 6); x.fill(); x.strokeStyle = white; x.lineWidth = 6; x.beginPath(); x.arc(134, 368, 12, -1.4, 1.4); x.stroke();
  }

  // ---- title ----
  const T = COPY[id];
  x.fillStyle = acc; x.fillRect(560, 120, 8, 250);
  const fit = (txt, weight, size, maxW) => { x.font = `${weight} ${size}px system-ui, -apple-system, 'Segoe UI', sans-serif`; const w = x.measureText(txt).width; if (w > maxW) x.font = `${weight} ${Math.floor(size * maxW / w)}px system-ui, -apple-system, 'Segoe UI', sans-serif`; };
  const maxW = W - 592 - 30;
  x.fillStyle = white; fit(T.title, 900, 120, maxW);
  x.shadowColor = hex(1, 1); x.shadowBlur = 24; x.fillText(T.title, 592, 236); x.shadowBlur = 0;
  x.fillStyle = acc; fit(T.line, 700, 44, maxW); x.fillText(T.line, 594, 300);
  x.fillStyle = 'rgba(246,247,255,0.7)'; fit(T.sub, 500, 28, maxW); x.fillText(T.sub, 594, 346);
  // border
  x.strokeStyle = hex(1.2); x.lineWidth = 10; x.strokeRect(5, 5, W - 10, H - 10);
}

/**
 * @param {{root:THREE.Object3D, world:object, CONFIG:object, track:(o:any)=>any}} p
 */
export function createBillboards({ root, world, CONFIG, track }) {
  const boards = {};
  const steel = track(new THREE.MeshStandardMaterial({ color: 0x7a7e86, metalness: 0.5, roughness: 0.45 }));
  const backMat = track(new THREE.MeshStandardMaterial({ color: 0x3b3f48, metalness: 0.3, roughness: 0.6 }));
  for (const b of world.buildings) {
    const def = CONFIG.buildings.find((d) => d.id === b.id);
    const M = b.mast;
    const width = 7.2, height = 3.6; // overhangs the 5.4 m roof like a real rooftop ad
    const g = new THREE.Group();
    g.position.set(b.center.x, 0, b.center.z);
    g.rotation.y = Math.atan2(M.face.x, M.face.z);
    root.add(g);
    // legs (match the solid cylinders in the heightfield)
    const legGeo = track(new THREE.CylinderGeometry(M.radius, M.radius * 1.2, M.topY - b.roofY, 10));
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, steel);
      leg.position.set(s * M.half, (M.topY + b.roofY) / 2, -0.5); // behind the cabinet leg.castShadow = true; g.add(leg);
    }
    // cabinet + LED faces (front towards the start roof, a second face on the back so it reads from behind too)
    const midY = M.topY - height / 2;
    const cab = new THREE.Mesh(track(new THREE.BoxGeometry(width + 0.2, height + 0.2, 0.3)), backMat);
    cab.position.set(0, midY, 0); cab.castShadow = true; g.add(cab);
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const tex = track(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    drawBoard(canvas.getContext('2d'), b.id, def.color, null);
    tex.needsUpdate = true;
    const mat = track(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { map: { value: tex }, uTime: { value: 0 }, uBoost: { value: 1.25 } }, fog: false }));
    const planeGeo = track(new THREE.PlaneGeometry(width, height));
    const front = new THREE.Mesh(planeGeo, mat); front.position.set(0, midY, 0.16); g.add(front);
    const back = new THREE.Mesh(planeGeo, mat); back.position.set(0, midY, -0.16); back.rotation.y = Math.PI; g.add(back);
    // a strip of lamps along the top edge (where the web sticks)
    const lamp = new THREE.Mesh(track(new THREE.BoxGeometry(width + 0.2, 0.1, 0.42)), track(new THREE.MeshBasicMaterial({ color: new THREE.Color(def.color).multiplyScalar(1.4), toneMapped: false })));
    lamp.position.set(0, M.topY + 0.05, 0); g.add(lamp);
    boards[b.id] = { group: g, canvas, tex, mat, color: def.color };
  }

  /** Render the posed Spider-Gwen model into each board (call once the rigged model is loaded). */
  function paintGwen(renderer, avatar, playerHeight) {
    if (!avatar || avatar.isPlaceholder) return;
    const S = 768;
    const rt = new THREE.WebGLRenderTarget(S, S, { samples: 0 });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x6a7080, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(2, 3, 4); sc.add(key);
    const rim = new THREE.DirectionalLight(0xbfd8ff, 1.6); rim.position.set(-3, 2, -2); sc.add(rim);
    const h = playerHeight, cam = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
    const r = avatar.root, parent = r.parent, pos = r.position.clone(), rot = r.rotation.clone();
    const prevTarget = renderer.getRenderTarget(), prevColor = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    sc.add(r);
    const buf = new Uint8Array(S * S * 4);
    try {
      for (const id of Object.keys(boards)) {
        const pose = POSE[id]; if (!pose) continue;
        r.position.set(0, 0, 0); r.rotation.set(0, YAW[id] || 0, 0, 'YXZ');
        for (let i = 0; i < 40; i++) avatar.update(0.1, { state: 'cine', cinePose: pose, cineRate: 40, t: i * 0.1, hspeed: 0, vy: 0, grounded: true });
        r.updateMatrixWorld(true);
        const cy = id === 'work' ? 0.42 * h : 0.56 * h, dist = (0.74 * h) / Math.tan(THREE.MathUtils.degToRad(14)); // whole figure, head included
        cam.position.set(0, cy + 0.05 * h, dist); cam.lookAt(0, cy, 0);
        renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
        renderer.render(sc, cam);
        renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf);
        const img = new ImageData(S, S);
        for (let y = 0; y < S; y++) img.data.set(buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4); // flip Y
        const gc = document.createElement('canvas'); gc.width = S; gc.height = S; gc.getContext('2d').putImageData(img, 0, 0);
        const B = boards[id];
        drawBoard(B.canvas.getContext('2d'), id, B.color, gc);
        B.tex.needsUpdate = true;
      }
    } finally {
      renderer.setRenderTarget(prevTarget); renderer.setClearColor(prevColor, prevAlpha);
      if (parent) parent.add(r); r.position.copy(pos); r.rotation.copy(rot);
      rt.dispose();
    }
  }

  function update(t, selectedId, hoverId) {
    for (const id of Object.keys(boards)) {
      const B = boards[id];
      B.mat.uniforms.uTime.value = t;
      const k = id === selectedId ? 1.55 : id === hoverId ? 1.4 : 1.2;
      B.mat.uniforms.uBoost.value += (k - B.mat.uniforms.uBoost.value) * 0.1;
    }
  }

  return { boards, paintGwen, update };
}
