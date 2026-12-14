import * as THREE from 'three';
import { createSky } from './shaders/sky.js';
import { createBillboards } from './billboards.js';

// Everything here is presentation only. It dresses the supplied city GLB (it never replaces its geometry):
// night sky + fog, moon / neon lighting, lit windows, a distant skyline, and the four portfolio towers
// (neon frame, light beam, label, targeting reticle, distinct rooftop architecture).

// trims are desaturated towards a neutral architectural light, so they read as lit edges, not neon tubes
const TRIM_GREY = new THREE.Color(0xb8b4ae);
const hexColor = (hex, k = 1) => new THREE.Color(hex).lerp(TRIM_GREY, 0.45).multiplyScalar(k);
// Colours are never pushed above 1.0 (no HDR neon): with no post-processing there is nothing to bloom them, and
// values above 1 would only wash the colour out to white.

function windowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 256);
  let seed = 17;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let y = 4; y < 252; y += 12) {
    for (let x = 6; x < 122; x += 14) {
      const r = rnd();
      // real windows: warm tungsten, some cool office white, varied brightness (no neon-coloured windows)
      if (r < 0.4) { const k = 0.45 + 0.55 * rnd(); g.fillStyle = r < 0.1 ? `rgba(214,226,255,${k})` : `rgba(255,214,160,${k})`; g.fillRect(x, y, 8, 7); }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelTexture(text, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 72px "Arial Black", Impact, system-ui, sans-serif';
  g.shadowColor = color; g.shadowBlur = 28;
  g.fillStyle = '#ffffff';
  g.fillText(text, 256, 64);
  g.shadowBlur = 0;
  g.lineWidth = 3; g.strokeStyle = color;
  g.strokeText(text, 256, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function reticleTexture(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  g.strokeStyle = color; g.lineWidth = 6; g.shadowColor = color; g.shadowBlur = 14;
  g.beginPath(); g.arc(0, 0, 38, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 4; i++) { // corner ticks
    g.save(); g.rotate((i * Math.PI) / 2);
    g.beginPath(); g.moveTo(46, 0); g.lineTo(60, 0); g.stroke(); g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * @param {{scene:THREE.Scene, holder:THREE.Object3D, world:object, CONFIG:object}} p
 */
// The supplied building textures range from mid-grey to near-black. Tint each material so its texture's AVERAGE colour
// becomes the shared concrete (0x9a958d) while the texture's own detail (windows, panels) is kept: the city reads as one
// consistent palette and stays clearly lighter than Gwen's black suit.
const CONCRETE = new THREE.Color(0x9a958d); // linear after Color() conversion
function matchConcrete(m) {
  const img = m.map && m.map.image;
  if (typeof document === 'undefined' || !img || !img.width) { m.color.copy(CONCRETE).multiplyScalar(1.6); return; }
  try {
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, 32, 32);
    const d = x.getImageData(0, 0, 32, 32).data;
    const avg = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) avg[k] += Math.pow(d[i + k] / 255, 2.2);
    const n = d.length / 4, tgt = [CONCRETE.r, CONCRETE.g, CONCRETE.b];
    m.color.setRGB(...avg.map((a, k) => Math.min(2.6, Math.max(0.5, tgt[k] / Math.max(a / n, 1e-3))))); // capped: a bigger boost overflows the HDR buffer
  } catch { m.color.copy(CONCRETE).multiplyScalar(1.6); }
  // plain dielectric facade: a boosted albedo on a metal / glossy texel gives runaway highlights
  m.metalness = 0; m.metalnessMap = null; m.roughness = Math.max(m.roughness, 0.85);
  m.needsUpdate = true;
}

export function createNightCity({ scene, holder, world, CONFIG }) {
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const root = new THREE.Group();
  root.name = 'NightDressing';
  scene.add(root);
  const ground = world.ground;
  const V = CONFIG.visual;

  // ---- sky: procedural GLSL night sky (stars, moon, skyglow, clouds), follows the camera ---------------------
  const skyObj = createSky({ moonDir: new THREE.Vector3(-0.42, 0.74, 0.52) }) // sun direction;
  disposables.push(skyObj);
  const sky = skyObj.mesh;
  root.add(sky);
  scene.background = new THREE.Color(0x9fb6cf);
  scene.fog = new THREE.FogExp2(0xb4c4d6, 0.004); // replaced by fogLayers.js (same palette); kept so the dressing works standalone

  // ---- lighting ---------------------------------------------------------------------------------
  // realistic city night: cool steel-blue skylight from above, warm sodium bounce from the streets below, a weak
  // neutral moon key, and a low warm fill as if from the lit city across the river (no coloured neon key lights)
  // SUNNY DAY: blue skylight + warm ground bounce, a strong warm-white sun key (same direction as the sky's sun)
  root.add(new THREE.HemisphereLight(0xcfe0ff, 0x8a7c6a, 1.25));
  const moon = new THREE.DirectionalLight(0xfff1dc, 3.2);
  moon.position.set(-0.42, 0.74, 0.52).multiplyScalar(170);
  moon.castShadow = !!V.shadows;
  moon.shadow.mapSize.set(V.shadowMap || 2048, V.shadowMap || 2048);
  const sc = moon.shadow.camera;
  sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400;
  moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.05;
  root.add(moon, moon.target);
  const rim = new THREE.DirectionalLight(0xa9c2e8, 0.45); // cool sky fill from the opposite side
  rim.position.set(80, 40, -90);
  root.add(rim);

  // ---- lit windows on the supplied city materials ----------------------------------------------------
  const seen = new Set();
  holder.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      const isBuilding = m.map && /building|office|facade|grill|window/i.test(m.name || '');
      if (isBuilding) matchConcrete(m); // every textured tower averages the same light concrete as the rest of the city
      else if (m.color && m.color.getHSL({h:0,s:0,l:0}).l > 0.6) m.color.multiplyScalar(0.62); // pale roof / concrete: pulled down so it never blows out
      if (isBuilding) {
        m.emissiveMap = m.map;
        m.emissive = new THREE.Color(0xffd6a4); // tungsten interiors, not lavender
        m.emissiveIntensity = V.windowGlow;
        m.needsUpdate = true;
      }
    }
  });

  // ---- plain emissive facades -------------------------------------------------------------------------------
  // The supplied "Building with Windows" material is black with a flat WHITE emissive and no texture: it renders as a
  // glaring white slab (and it is the wall the player starts on). Its UVs are not a per-face mapping, so a texture
  // cannot be used: the window grid is generated in the shader from WORLD position instead (0.85 m x 1.15 m windows,
  // about half lit, warm / cyan / pink), on vertical faces only.
  const plain = new Set();
  holder.traverse((o) => {
    const m = o.isMesh && o.material;
    if (m && !m.map && !m.emissiveMap && m.emissive && m.emissive.getHex() !== 0) plain.add(m);
  });
  for (const m of plain) {
    m.color.set(0x9a958d); m.roughness = 0.8; m.metalness = 0.05;
    m.emissive = new THREE.Color(0x000000);
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * normal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\nfloat h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }')
        .replace('#include <emissivemap_fragment>', `
          vec3 an = abs(vWNrm);
          float hc = an.x > an.z ? vWPos.z : vWPos.x;
          vec2 cell = vec2(hc / 0.85, vWPos.y / 1.15);
          vec2 id = floor(cell); vec2 f = fract(cell);
          float win = step(0.16, f.x) * step(f.x, 0.84) * step(0.2, f.y) * step(f.y, 0.8);
          float lit = step(0.5, h21(id + (an.x > an.z ? 11.0 : 0.0)));
          float vertical = step(an.y, 0.5);
          // real interiors: mostly warm tungsten, some cool office fluorescents, per-window brightness (blinds, lamps)
          vec3 wc = mix(vec3(1.0, 0.74, 0.46), vec3(0.78, 0.86, 1.0), step(0.78, h21(id + 3.0)));
          float dim = 0.45 + 0.55 * h21(id + 5.0);
          float blind = mix(1.0, smoothstep(0.35, 0.4, f.y), step(0.7, h21(id + 9.0)));
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.30, 0.34, 0.40), win * vertical); // daytime: dark glass panes in a light concrete wall
          totalEmissiveRadiance = wc * win * lit * vertical * dim * blind * 0.04; // daytime: interiors barely show
        `);
    };
    m.needsUpdate = true;
  }

  // ---- wide dark ground so the city does not float in the void --------------------------------------------
  const gmat = track(new THREE.MeshStandardMaterial({ color: 0x34343a, roughness: 0.85, metalness: 0.0, name: 'asphalt' })); // wetness comes from realism.js
  const gplane = new THREE.Mesh(track(new THREE.PlaneGeometry(1400, 1400)), gmat);
  gplane.rotation.x = -Math.PI / 2;
  gplane.position.y = ground - 0.03;
  gplane.receiveShadow = true;
  root.add(gplane);

  // ---- distant skyline ----------------------------------------------------------------------------------
  const winTex = track(windowTexture());
  winTex.repeat.set(2, 9);
  winTex.anisotropy = 8; // no moire on the distant towers when the texture is seen at a grazing angle
  const skyMat = track(new THREE.MeshStandardMaterial({ color: 0x6a7282, roughness: 0.8, metalness: 0.1, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.04 }));
  const N = V.skylineCount;
  const sk = CONFIG.layout.skyline;
  const sky3 = new THREE.InstancedMesh(track(new THREE.BoxGeometry(1, 1, 1)), skyMat, N);
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  let placed = 0;
  while (placed < N) {
    const ang = rnd() * Math.PI * 2, r = sk.innerRadius + Math.pow(rnd(), 0.8) * 230;
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    if (Math.abs(x) < 46 && Math.abs(z) < 46) continue;
    const h = sk.minH + rnd() * sk.rangeH + (r - sk.innerRadius) * sk.slope, w = 9 + rnd() * 16, d = 9 + rnd() * 16;
    sv.set(w, h, d);
    pv.set(x, ground + h / 2, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
    m4.compose(pv, q, sv);
    sky3.setMatrixAt(placed++, m4);
  }
  sky3.frustumCulled = false;
  root.add(sky3);

  // ---- portfolio towers: a rooftop LED billboard each (no neon frames, floating labels, beams or masts) ---------------
  const towers = {};
  const billboards = createBillboards({ root, world, CONFIG, track });
  for (const b of world.buildings) {
    const def = CONFIG.buildings.find((d) => d.id === b.id);
    const light = new THREE.PointLight(new THREE.Color(def.color).lerp(new THREE.Color(0xffd2a0), 0.6), 6, 30, 2); // the board's glow on the roof
    light.position.set(b.center.x + b.mast.face.x * 1.2, b.roofY + 2.2, b.center.z + b.mast.face.z * 1.2);
    root.add(light);
    towers[b.id] = { b, def, light, board: billboards.boards[b.id] };
  }

  // ---- the home rooftop: a few props + a soft pink light ---------------------------------------------------
  const home = world.home;
  const hg = new THREE.Group(); root.add(hg);
  const hsolid = track(new THREE.MeshStandardMaterial({ color: 0x8c8882, metalness: 0.1, roughness: 0.8 })); // rooftop vents/boxes: concrete
  for (const [dx, dz, w, h, d] of [[-1.7, 1.5, 1.3, 0.9, 1.0], [1.5, 1.7, 1.0, 0.7, 1.2]]) {
    const box = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), hsolid);
    box.position.set(home.center.x + dx, home.roofY + h / 2, home.center.z + dz); box.castShadow = true; hg.add(box);
  }
  const hl = new THREE.PointLight(0xffb878, 4, 20, 2); // a bare rooftop bulb
  hl.position.set(home.center.x, home.roofY + 3, home.center.z + 1.5);
  hg.add(hl);

  // ---- per-frame ----------------------------------------------------------------------------------------------
  const tmp = new THREE.Color();
  function update(dt, t, s) {
    skyObj.update(t, s.cameraPosition);
    billboards.update(t, s.selectedId, s.hoverId);
    for (const id of Object.keys(towers)) {
      const T = towers[id];
      T.light.intensity = id === s.selectedId ? 10 : id === s.hoverId ? 8 : 6;
    }
  }

  return {
    root, towers, moon, update, billboards,
    dispose() {
      scene.remove(root);
      for (const d of disposables) d.dispose?.();
    },
  };
}
