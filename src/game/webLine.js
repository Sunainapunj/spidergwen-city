import * as THREE from 'three';

const SEG = 28;
const STRANDS = 3;

function makeSplatTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 3;
  g.translate(64, 64);
  for (let i = 0; i < 10; i++) { // radial spokes
    const a = (i / 10) * Math.PI * 2;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 60, Math.sin(a) * 60); g.stroke();
  }
  for (const r of [14, 28, 44, 58]) { // sagging rings between the spokes
    g.beginPath();
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2, a2 = ((i + 0.5) / 10) * Math.PI * 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.quadraticCurveTo(Math.cos(a2 - 0.31) * r * 0.82, Math.sin(a2 - 0.31) * r * 0.82, x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Visual for the character's web. Pure presentation: all physics live in character.js. */
export function createWebLine() {
  const group = new THREE.Group();
  group.name = 'Web';
  group.visible = false;

  const lines = [];
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, toneMapped: false });
  for (let k = 0; k < STRANDS; k++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 3), 3));
    const line = new THREE.Line(geo, lineMat);
    line.frustumCulled = false;
    group.add(line);
    lines.push(line);
  }
  const splatTex = makeSplatTexture();
  const splat = new THREE.Sprite(new THREE.SpriteMaterial({ map: splatTex, transparent: true, depthTest: false, toneMapped: false, color: 0xffd6ee }));
  splat.visible = false;
  splat.renderOrder = 10;
  group.add(splat);

  const a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3();
  let attachedFor = 0;

  /**
   * @param {object|null} web   character.web  ({phase, anchor, tipDist}) or null
   * @param {object|null} rope  character.rope ({anchor, L}) while swinging
   * @param {{x,y,z}} hand      current hand position
   * @param {number} time       seconds (for the wobble)
   */
  function update(web, rope, hand, time, dt) {
    if (!web) { group.visible = false; attachedFor = 0; return; }
    group.visible = true;
    a.set(hand.x, hand.y, hand.z);
    b.set(web.anchor.x, web.anchor.y, web.anchor.z);
    dir.subVectors(b, a);
    const dist = dir.length() || 1;
    dir.divideScalar(dist);

    let end, slack = 0, tension = 1;
    if (web.phase === 'flying') {
      const tip = Math.min(dist, web.tipDist || 0);
      end = a.clone().addScaledVector(dir, tip);
      splat.visible = false;
      attachedFor = 0;
    } else {
      end = b;
      attachedFor += dt;
      const L = rope ? rope.L : dist;
      slack = Math.max(0, L - dist); // a rope longer than the straight line sags
      tension = THREE.MathUtils.clamp(1 - slack * 0.4, 0, 1);
      splat.visible = true;
      splat.position.copy(b);
      splat.scale.setScalar(1.4 + Math.min(1, attachedFor * 6) * 0.6);
    }

    side.crossVectors(dir, new THREE.Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    up.crossVectors(side, dir).normalize();
    const wobble = (web.phase === 'attached' ? 0.18 * Math.exp(-attachedFor * 2.2) : 0.05) * Math.sin(time * 40);

    for (let k = 0; k < STRANDS; k++) {
      const arr = lines[k].geometry.attributes.position.array;
      const ph = (k / STRANDS) * Math.PI * 2;
      for (let i = 0; i <= SEG; i++) {
        const u = i / SEG, env = Math.sin(u * Math.PI); // 0 at both ends: strands meet at hand and anchor
        const twist = u * 9 + time * 3 + ph;
        const r = 0.05 * env * (0.4 + 0.6 * (1 - tension)) + 0.012 * env;
        p.lerpVectors(a, end, u);
        p.addScaledVector(side, Math.cos(twist) * r + wobble * env);
        p.addScaledVector(up, Math.sin(twist) * r - slack * 0.35 * 4 * u * (1 - u));
        arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z;
      }
      lines[k].geometry.attributes.position.needsUpdate = true;
    }
    lineMat.opacity = 0.65 + 0.3 * tension;
  }

  return {
    group,
    update,
    dispose() {
      lines.forEach((l) => l.geometry.dispose());
      lineMat.dispose();
      splat.material.dispose();
      splatTex.dispose();
    },
  };
}
