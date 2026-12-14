import * as THREE from 'three';

// Visual for the two free webs (left hand / right hand). Pure presentation: all physics live in characterWebs.js / ropePhysics.js.
// Each side owns its strands, anchor splat and glow, so both lines are always independently visible.
const SEG = 26;
const STRANDS = 3;
const TINT = { L: 0xbff6ff, R: 0xffd0ec }; // faint cyan / magenta cast on the white silk, so the two hands read apart

function makeSplatTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 3;
  g.translate(64, 64);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 60, Math.sin(a) * 60); g.stroke(); }
  for (const r of [14, 28, 44, 58]) {
    g.beginPath();
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2, a2 = ((i + 0.5) / 10) * Math.PI * 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y); else g.quadraticCurveTo(Math.cos(a2 - 0.31) * r * 0.82, Math.sin(a2 - 0.31) * r * 0.82, x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStrand(side, splatTex, glowColor) {
  const group = new THREE.Group();
  group.name = `Web${side}`;
  group.visible = false;
  const mat = new THREE.LineBasicMaterial({ color: TINT[side], transparent: true, opacity: 0.95, toneMapped: false });
  const lines = [];
  for (let k = 0; k < STRANDS; k++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 3), 3));
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    group.add(line); lines.push(line);
  }
  // a thicker, additive glow line that brightens with tension (the "taut rope" read)
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 3), 3));
  const gMat = new THREE.LineBasicMaterial({ color: glowColor, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glow = new THREE.Line(gGeo, gMat);
  glow.frustumCulled = false;
  group.add(glow);
  const splat = new THREE.Sprite(new THREE.SpriteMaterial({ map: splatTex, transparent: true, depthTest: false, toneMapped: false, color: TINT[side] }));
  splat.visible = false; splat.renderOrder = 10;
  group.add(splat);
  return { group, lines, mat, glow, gMat, splat, attachedFor: 0, tension: 0 };
}

export function createDualWebs() {
  const group = new THREE.Group();
  group.name = 'DualWebs';
  const splatTex = makeSplatTexture();
  const S = { L: makeStrand('L', splatTex, 0x16d9f2), R: makeStrand('R', splatTex, 0xff2d9a) };
  group.add(S.L.group, S.R.group);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), dir = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3(), end = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);

  function one(key, web, hand, time, dt) {
    const s = S[key];
    if (!web) { s.group.visible = false; s.attachedFor = 0; s.tension = 0; return; }
    s.group.visible = true;
    a.set(hand.x, hand.y, hand.z);
    b.set(web.anchor.x, web.anchor.y, web.anchor.z);
    dir.subVectors(b, a);
    const dist = dir.length() || 1;
    dir.divideScalar(dist);
    const fading = web.phase === 'fading';
    const fade = fading ? THREE.MathUtils.clamp(web.fade, 0, 1) : 0;
    let slack = 0, tension = 0;
    if (web.phase === 'flying') {
      end.copy(a).addScaledVector(dir, Math.min(dist, web.tipDist || 0));
      s.splat.visible = false; s.attachedFor = 0;
    } else {
      end.copy(b);
      s.attachedFor += dt;
      const L = web.L || dist;
      slack = Math.max(0, L - dist);
      tension = THREE.MathUtils.clamp(1 - slack * 0.45, 0, 1);
      s.splat.visible = true;
      s.splat.position.copy(b);
      s.splat.scale.setScalar((1.2 + Math.min(1, s.attachedFor * 6) * 0.6) * (1 - fade * 0.6));
      s.splat.material.opacity = 1 - fade;
    }
    s.tension += (tension - s.tension) * (1 - Math.exp(-12 * dt));
    side.crossVectors(dir, Y);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    up.crossVectors(side, dir).normalize();
    const wobble = ((web.phase === 'flying') ? 0.05 : 0.16 * Math.exp(-s.attachedFor * 2.2)) * Math.sin(time * 40) + fade * 0.25 * Math.sin(time * 18 + dist);
    const sag = slack * 0.35 * 4 + fade * 0.8 * Math.min(1, dist / 12); // a released web goes limp and droops
    for (let k = 0; k < STRANDS + 1; k++) {
      const arr = (k < STRANDS ? s.lines[k] : s.glow).geometry.attributes.position.array;
      const ph = (k / STRANDS) * Math.PI * 2;
      for (let i = 0; i <= SEG; i++) {
        const u = i / SEG, env = Math.sin(u * Math.PI);
        const twist = u * 9 + time * 3 + ph;
        const r = k < STRANDS ? 0.045 * env * (0.4 + 0.6 * (1 - s.tension)) + 0.01 * env : 0.0;
        p.lerpVectors(a, end, u);
        p.addScaledVector(side, Math.cos(twist) * r + wobble * env);
        p.addScaledVector(up, Math.sin(twist) * r - sag * u * (1 - u));
        arr[i * 3] = p.x; arr[i * 3 + 1] = p.y; arr[i * 3 + 2] = p.z;
      }
      (k < STRANDS ? s.lines[k] : s.glow).geometry.attributes.position.needsUpdate = true;
    }
    s.mat.opacity = (0.55 + 0.4 * s.tension) * (1 - fade);
    s.gMat.opacity = web.phase === 'flying' ? 0.25 * (1 - fade) : (0.12 + 0.6 * s.tension * s.tension) * (1 - fade);
  }

  return {
    group,
    /** @param {{L:object|null,R:object|null}} webs  @param {{L:{x,y,z},R:{x,y,z}}} hands  world wrist positions */
    update(webs, hands, time, dt) { one('L', webs.L, hands.L, time, dt); one('R', webs.R, hands.R, time, dt); },
    tension(k) { return S[k].tension; },
    dispose() {
      for (const k of ['L', 'R']) {
        S[k].lines.forEach((l) => l.geometry.dispose());
        S[k].glow.geometry.dispose(); S[k].mat.dispose(); S[k].gMat.dispose(); S[k].splat.material.dispose();
      }
      splatTex.dispose();
    },
  };
}
