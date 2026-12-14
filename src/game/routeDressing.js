import * as THREE from 'three';

// Presentation for the traversal route (routeCity.js data): intermediate buildings with lit windows and neon edges,
// gantries (pole + arm + glowing anchor), antennae and the launch pole. Everything is instanced / shared-material and light on
// draw calls; no per-frame allocations.


/** Same world-position window grid the supplied city uses, with a tint and a per-building seed. */
export function windowMaterial(tint, seed, track) {
  const m = track(new THREE.MeshStandardMaterial({ color: 0x9a958d, roughness: 0.82, metalness: 0.05 }));
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTint = { value: new THREE.Color(tint) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\nuniform vec3 uTint;\nfloat h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <emissivemap_fragment>', `
        vec3 an = abs(vWNrm);
        float hc = an.x > an.z ? vWPos.z : vWPos.x;
        vec2 cell = vec2(hc / 0.85, vWPos.y / 1.15);
        vec2 id = floor(cell) + ${seed.toFixed(1)}; vec2 f = fract(cell);
        float win = step(0.16, f.x) * step(f.x, 0.84) * step(0.2, f.y) * step(f.y, 0.8);
        float lit = step(0.46, h21(id + (an.x > an.z ? 11.0 : 0.0)));
        float vertical = step(an.y, 0.5);
        vec3 wc = mix(vec3(1.0, 0.74, 0.46), vec3(0.78, 0.86, 1.0), step(0.78, h21(id + 3.0)));
        wc = mix(wc, uTint, 0.12 * step(0.9, h21(id + 4.0)));        // the odd tinted window, not a neon facade
        float dim = 0.45 + 0.55 * h21(id + 5.0);
        float blind = mix(1.0, smoothstep(0.35, 0.4, f.y), step(0.7, h21(id + 9.0)));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.30, 0.34, 0.40), win * vertical); // daytime: dark glass panes in a light concrete wall
        totalEmissiveRadiance = wc * win * lit * vertical * dim * blind * 0.04;
      `);
  };
  return m;
}

/**
 * @param {{scene:THREE.Scene, world:object, CONFIG:object}} p
 */
export function createRouteDressing({ scene, world, CONFIG }) {
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };
  const root = new THREE.Group();
  root.name = 'RouteDressing';
  scene.add(root);
  const route = world.route;
  const ground = world.ground;
  const neon = CONFIG.visual.neon ?? 1;
  const dark = track(new THREE.MeshStandardMaterial({ color: 0x7a7e86, metalness: 0.5, roughness: 0.45 })); // steel, kept lighter than Gwen's black suit
  const anim = [];
  const aviation = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a14).multiplyScalar(0.9), toneMapped: false }));

  const glowMat = (hex, o = 1) => track(new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).lerp(new THREE.Color(0xb8b4ae), 0.45).multiplyScalar(neon * o), toneMapped: false }));

  // ---- new buildings --------------------------------------------------------------------------------
  let seed = 3;
  for (const b of route.buildings) {
    if (!b.isNew) continue;
    const g = new THREE.Group(); g.name = `Route_${b.id}`; root.add(g);
    const h = b.roofY - ground;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(b.w, h, b.d)), windowMaterial(b.color, (seed += 17), track));
    body.position.set(b.x, ground + h / 2, b.z);
    body.castShadow = true; body.receiveShadow = true;
    g.add(body);
    // neon edges: four posts + roof rim, like the portfolio towers but thinner and dimmer so the four destinations stay the stars
    const edge = glowMat(b.color, 0.7);
    const post = track(new THREE.BoxGeometry(0.12, h, 0.12));
    for (const [x, z] of [[b.minX, b.minZ], [b.maxX, b.minZ], [b.minX, b.maxZ], [b.maxX, b.maxZ]]) {
      const m = new THREE.Mesh(post, edge); m.position.set(x, ground + h / 2, z); g.add(m);
    }
    const rimX = track(new THREE.BoxGeometry(b.w + 0.12, 0.1, 0.12)), rimZ = track(new THREE.BoxGeometry(0.12, 0.1, b.d + 0.12));
    for (const z of [b.minZ, b.maxZ]) { const m = new THREE.Mesh(rimX, edge); m.position.set(b.x, b.roofY + 0.05, z); g.add(m); }
    for (const x of [b.minX, b.maxX]) { const m = new THREE.Mesh(rimZ, edge); m.position.set(x, b.roofY + 0.05, b.z); g.add(m); }
    // landing pad: a ring on every route roof, so "land here" reads at a glance
    const pad = new THREE.Mesh(track(new THREE.RingGeometry(0.9, 1.0, 32)), track(new THREE.MeshBasicMaterial({ color: new THREE.Color(b.color).multiplyScalar(neon), transparent: true, opacity: 0.55, side: THREE.DoubleSide, toneMapped: false, depthWrite: false })));
    pad.rotation.x = -Math.PI / 2; pad.position.set(b.x + (b.w > 4.6 ? 1.4 : 0), b.roofY + 0.04, b.z + (b.w > 4.6 ? 1.4 : 0));
    if (b.w > 4.6) pad.position.set(b.x + 1.1, b.roofY + 0.04, b.z - 1.1);
    g.add(pad);
    // roof props (visual only, kept off the centre where the antenna / gantry pole stands)
    const prop = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 0.5, 0.7)), dark);
    prop.position.set(b.minX + 0.7, b.roofY + 0.25, b.minZ + 0.7); prop.castShadow = true; g.add(prop);
  }

  // ---- antennae (short mast + blinking beacon) ------------------------------------------------------------
  const beacons = [];
  for (const a of route.antennae) {
    const m = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.12, a.topY - a.baseY, 8)), dark);
    m.position.set(a.x, (a.topY + a.baseY) / 2, a.z); m.castShadow = true; root.add(m);
    const tip = new THREE.Mesh(track(new THREE.SphereGeometry(0.1, 8, 6)), aviation); // small red aviation light, not a coloured target
    tip.position.set(a.x, a.topY, a.z); root.add(tip);
    // crossbars: a small antenna array
    for (const [y, w] of [[a.topY - 0.7, 1.1], [a.topY - 1.4, 0.7]]) {
      const bar = new THREE.Mesh(track(new THREE.BoxGeometry(w, 0.05, 0.05)), dark);
      bar.position.set(a.x, y, a.z); root.add(bar);
    }
    beacons.push(tip);
  }

  // ---- gantries: pole + horizontal arm + glowing anchor ---------------------------------------------------
  for (const g of route.gantries) {
    const top = g.anchor.y, base = g.base.y;
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.3, top - base, 10)), dark);
    pole.position.set(g.base.x, (top + base) / 2, g.base.z); pole.castShadow = true; root.add(pole);
    const dx = g.anchor.x - g.base.x, dz = g.anchor.z - g.base.z, len = Math.hypot(dx, dz);
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(len, 0.22, 0.22)), dark);
    arm.position.set((g.base.x + g.anchor.x) / 2, top, (g.base.z + g.anchor.z) / 2);
    arm.rotation.y = -Math.atan2(dz, dx); arm.castShadow = true; root.add(arm);
    // diagonal brace
    const bl = Math.hypot(len * 0.5, 1.6);
    const brace = new THREE.Mesh(track(new THREE.BoxGeometry(bl, 0.12, 0.12)), dark);
    brace.position.set(g.base.x + dx * 0.25, top - 0.8, g.base.z + dz * 0.25);
    brace.rotation.y = -Math.atan2(dz, dx); brace.rotation.z = Math.atan2(1.6, len * 0.5); root.add(brace);
    const orb = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 10, 8)), aviation);
    orb.position.set(g.anchor.x, g.anchor.y, g.anchor.z); root.add(orb);
    const light = new THREE.PointLight(new THREE.Color(g.color).lerp(new THREE.Color(0xffd2a0), 0.6), 3.5, 22, 2);
    light.position.copy(orb.position); root.add(light);
  }

  // (the launch pole on the start roof was removed: nothing on the roofs but the buildings themselves)

  // (the marked-anchor highlight rings were removed: too many pink / cyan targets on screen)

  /**
   * @param {{playerPos:{x,y,z}, cameraPosition:THREE.Vector3, aimedAnchorId:string|null, objectiveAnchorId:string|null, range:number}} s
   */
  function update(dt, t, s) {
    for (const f of anim) f(dt, t);
  }

  return {
    root, update,
    dispose() { scene.remove(root); for (const d of disposables) d.dispose?.(); },
  };
}
