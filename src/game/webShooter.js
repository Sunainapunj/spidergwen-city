// Web SHOOTING (aim, anchor choice, line of sight). Pure: no three.js, no DOM. Rope PHYSICS lives in ropePhysics.js.
//
// A shot is: a ray from the camera (through the crosshair or the mouse cursor) -> the first surface it hits ->
// optionally snapped to a nearby marked anchor (pole tops, antenna, roof corners: "aim assist") -> checked for
// range and for a clear line from the HAND, so a web can never pass through a building.

/** First solid point along a ray, found by marching the heightfield (walls are cliffs). null = nothing in range. */
export function rayHit(hf, o, d, maxDist, step = 0.12) {
  let prev = 0;
  for (let t = step; t <= maxDist; t += step) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    const h = hf.heightAt(x, z);
    if (h > -Infinity && h >= y) {
      let lo = prev, hi = t; // bisect to the surface
      for (let i = 0; i < 9; i++) {
        const m = (lo + hi) / 2;
        if (hf.heightAt(o.x + d.x * m, o.z + d.z * m) >= o.y + d.y * m) hi = m; else lo = m;
      }
      const m = lo; // the last point still in the air: the web sticks ON the surface, not inside it
      return { x: o.x + d.x * m, y: o.y + d.y * m, z: o.z + d.z * m, t: m };
    }
    prev = t;
  }
  return null;
}

/** True when the straight line a -> b stays out of solid geometry (the last `endClear` metres at b are ignored: the anchor sits ON a surface). */
export function clearLine(hf, a, b, endClear = 0.7, step = 0.3) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return true;
  const n = Math.max(1, Math.floor((len - endClear) / step));
  for (let i = 1; i <= n; i++) {
    const k = (i * step) / len;
    if (k >= 1) break;
    const h = hf.heightAt(a.x + dx * k, a.z + dz * k);
    if (h > -Infinity && h > a.y + dy * k + 0.05) return false;
  }
  return true;
}

/**
 * Choose where a web from `hand` lands for the aim ray `aim` ({ox,oy,oz,dx,dy,dz}, dir normalised).
 * @returns {{ok:true,point:{x,y,z},kind:'anchor'|'surface',anchorId?:string}|{ok:false,reason:string}}
 */
export function chooseAnchor(hf, anchors, hand, aim, cfg) {
  const o = { x: aim.ox, y: aim.oy, z: aim.oz }, d = { x: aim.dx, y: aim.dy, z: aim.dz };
  // 1) aim assist: a marked anchor close to the ray (angle), in range, with a clear line from the hand
  let best = null, bestAng = cfg.snapAngle;
  for (const a of anchors || []) {
    const vx = a.x - o.x, vy = a.y - o.y, vz = a.z - o.z;
    const vl = Math.hypot(vx, vy, vz);
    if (vl < 1) continue;
    const ang = Math.acos(Math.min(1, Math.max(-1, (vx * d.x + vy * d.y + vz * d.z) / vl)));
    if (ang >= bestAng) continue;
    const dist = Math.hypot(a.x - hand.x, a.y - hand.y, a.z - hand.z);
    if (dist < cfg.minRange || dist > cfg.maxRange) continue;
    if (!clearLine(hf, hand, a)) continue;
    best = a; bestAng = ang;
  }
  if (best) return { ok: true, point: { x: best.x, y: best.y, z: best.z }, kind: 'anchor', anchorId: best.id };

  // 2) free aim: the first surface under the crosshair
  const hit = rayHit(hf, o, d, cfg.maxRange + 25);
  if (!hit) return { ok: false, reason: 'nothing to attach to there' };
  let p = hit;
  if (!clearLine(hf, hand, p)) {
    // something is between the hand and the aimed point: the web sticks to whatever it hits first
    const h2 = rayHit(hf, hand, norm({ x: p.x - hand.x, y: p.y - hand.y, z: p.z - hand.z }), cfg.maxRange + 5);
    if (!h2) return { ok: false, reason: 'blocked' };
    p = h2;
  }
  const dist = Math.hypot(p.x - hand.x, p.y - hand.y, p.z - hand.z);
  if (dist > cfg.maxRange) return { ok: false, reason: 'too far' };
  if (dist < cfg.minRange) return { ok: false, reason: 'too close' };
  return { ok: true, point: { x: p.x, y: p.y, z: p.z }, kind: 'surface' };
}

function norm(v) { const l = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / l, y: v.y / l, z: v.z / l }; }
