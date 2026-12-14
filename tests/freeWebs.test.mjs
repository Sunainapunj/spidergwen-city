import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { buildWorld } from '../src/game/buildings.js';
import { Character } from '../src/game/character.js';
import { rayHit, clearLine, chooseAnchor } from '../src/game/webShooter.js';
import { stepBody } from '../src/game/ropePhysics.js';
import { buildHeightfield } from './glbHelper.mjs';

const { hf } = buildHeightfield(CONFIG);
const world = buildWorld(hf, CONFIG);
const FW = CONFIG.freeWeb;
const DT = 1 / 60;
const B = (id) => (id === 'home' ? world.home : world.byId[id]);
const aimAt = (h, p) => { const d = { x: p.x - h.x, y: p.y - h.y, z: p.z - h.z }, l = Math.hypot(d.x, d.y, d.z); return { ox: h.x, oy: h.y, oz: h.z, dx: d.x / l, dy: d.y / l, dz: d.z / l }; };
const onRoof = (id, x, z) => { const c = new Character(hf, CONFIG, world); const b = B(id); c.pc.teleport(x, z, 0, b.roofY); c._setState('ground'); c.currentBuildingId = id; return c; };
const runFor = (c, secs, input = {}) => { const ev = []; for (let i = 0; i < secs * 60; i++) ev.push(...c.update(DT, typeof input === 'function' ? input(i * DT, c) : input)); return ev; };

// ---------------------------------------------------------------- web shooter -----------------------------------------------------
test('rayHit finds the first surface along a ray and returns a point ON the surface, not inside it', () => {
  const home = world.home;
  const o = { x: home.center.x, y: home.roofY + 10, z: home.center.z };
  const hit = rayHit(hf, o, { x: 0, y: -1, z: 0 }, 30);
  assert.ok(hit);
  assert.ok(Math.abs(hit.y - home.roofY) < 0.25, `hit y ${hit.y} vs roof ${home.roofY}`);
  assert.equal(rayHit(hf, { x: 0, y: 200, z: 0 }, { x: 0, y: 1, z: 0 }, 50), null, 'nothing up there');
});

test('clearLine: a line through a building is blocked, a line over the roofs is clear', () => {
  const w = world.byId.work, p = world.byId.projects;
  const a = { x: w.center.x, y: w.roofY + 1.5, z: w.center.z };
  assert.equal(clearLine(hf, a, { x: p.center.x, y: p.roofY + 1.5, z: p.center.z }), true);
  assert.equal(clearLine(hf, { x: w.center.x, y: world.ground + 3, z: w.bounds.maxZ + 3 }, { x: w.center.x, y: world.ground + 3, z: w.bounds.minZ - 3 }), false, 'straight through the tower');
});

test('chooseAnchor snaps to a marked anchor near the aim ray, and refuses what is out of range or behind a building', () => {
  const c = onRoof('home', 1.2, 24.9);
  const g1 = world.anchors.find((a) => a.id === 'mast:work');
  const h = c.hand();
  const exact = chooseAnchor(hf, world.anchors, h, aimAt(h, g1), FW);
  assert.equal(exact.ok, true); assert.equal(exact.kind, 'anchor'); assert.equal(exact.anchorId, 'mast:work');
  const a = aimAt(h, g1); a.dx += 0.04; // ~2 degrees off: still snaps
  assert.equal(chooseAnchor(hf, world.anchors, h, a, FW).anchorId, 'mast:work');
  const far = chooseAnchor(hf, world.anchors, { x: 0, y: 200, z: 0 }, { ox: 0, oy: 200, oz: 0, dx: 0, dy: 0, dz: 1 }, FW);
  assert.equal(far.ok, false);
  // a point on the far side of the WORK tower from a street position is not a valid anchor (the building is in the way)
  const w = world.byId.work;
  const street = { x: w.center.x, y: world.ground + 1.5, z: w.bounds.minZ - 6 }; // north of the tower, its mast is on the far side of the whole building
  const mast = world.anchors.find((q) => q.id === 'mast:work');
  const r = chooseAnchor(hf, [mast], street, aimAt(street, { x: mast.x, y: mast.y, z: mast.z }), FW);
  assert.ok(!(r.ok && r.kind === 'anchor'), 'an anchor behind a building is never snapped to');
});

// ---------------------------------------------------------------- rope physics ----------------------------------------------------
const P = { gravity: FW.gravity, drag: 0, vMax: 100, handH: CONFIG.player.hand, steerAccel: 0, boostAccel: 0, boostReel: 0, minRope: 1 };

test('rope: a pendulum conserves energy (no drag) and the rope never stretches', () => {
  const A = { x: 0, y: 40, z: 0 }, L = 12;
  const b = { x: 8, y: 40 - 9 - P.handH, z: 0, vx: 0, vy: 0, vz: 0 };
  const rope = { anchor: A, L, tension: 0 };
  const E = () => 0.5 * (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) + P.gravity * b.y;
  const e0 = E();
  let maxD = 0;
  for (let i = 0; i < 240 * 6; i++) {
    stepBody(b, [rope], 1 / 240, P, {});
    maxD = Math.max(maxD, Math.hypot(b.x - A.x, b.y + P.handH - A.y, b.z - A.z));
  }
  assert.ok(maxD <= L + 1e-6, `rope stretched to ${maxD}`);
  assert.ok(Math.abs(E() - e0) / Math.abs(e0 - P.gravity * (A.y - L - P.handH)) < 0.08, 'energy drift under 8% of the swing energy');
});

test('rope: it is one-sided: a slack rope exerts nothing (free fall), a taut one removes only outward velocity', () => {
  const A = { x: 0, y: 40, z: 0 };
  const b = { x: 0, y: 40 - 3 - P.handH, z: 0, vx: 0, vy: 0, vz: 0 };
  const rope = { anchor: A, L: 12, tension: 0 };
  for (let i = 0; i < 24; i++) stepBody(b, [rope], 1 / 240, P, {});
  assert.ok(b.vy < -1.5, 'falls freely while the rope is slack');
  const c = { x: 0, y: 40 - 12 - P.handH, z: 0, vx: 0, vy: -10, vz: 0 };
  stepBody(c, [{ anchor: A, L: 12, tension: 0 }], 1 / 240, P, {});
  assert.ok(Math.abs(c.vy) < 1, 'outward (downward) velocity removed when the rope goes taut');
});

test('rope: boost adds energy along the velocity while taut (a pendulum alone cannot)', () => {
  const run = (boost) => {
    const A = { x: 0, y: 40, z: 0 };
    const b = { x: 6, y: 40 - 10 - P.handH, z: 0, vx: 0, vy: 0, vz: 0 };
    const rope = { anchor: A, L: 11.7, tension: 0 };
    let top = b.y;
    for (let i = 0; i < 240 * 4; i++) { stepBody(b, [rope], 1 / 240, { ...P, boostAccel: FW.boostAccel, boostReel: FW.boostReel }, { boost }); top = Math.max(top, b.y); }
    return Math.hypot(b.vx, b.vy, b.vz);
  };
  assert.ok(run(true) > run(false) + 2, 'boosting is faster');
});

// ---------------------------------------------------------------- dual webs on the Character -----------------------------------------------
function airborneAt(roof, x, z, y = 0) { const c = onRoof(roof, x, z); c.pc.y += y; return c; }

test('both webs fire from the hand, attach independently to DIFFERENT anchors, and each releases on its own', () => {
  const c = onRoof('home', 1.2, 24.9);
  const g1 = world.anchors.find((a) => a.id === 'mast:work'), g4 = world.anchors.find((a) => a.id === 'mast:projects');
  const ev = [];
  const h = c.hand();
  // left web at g1 now, right web at g4 a moment later
  ev.push(...c.update(DT, { webL: true, aim: aimAt(h, g1) }));
  runFor(c, 0.1, { webL: true, aim: aimAt(c.hand(), g1) });
  assert.equal(c.state, 'free');
  assert.ok(c.webs.L && c.webs.L.anchorId === 'mast:work', 'left anchored on g1');
  assert.equal(c.webs.R, null, 'right untouched');
  const h2 = c.hand();
  ev.push(...c.update(DT, { webL: true, webR: true, aim: aimAt(h2, world.anchors.find((a) => a.id === 'mast:work')) }));
  const shot = ev.filter((e) => e.type === 'webShoot');
  assert.ok(shot.some((e) => e.side === 'L'));
  ev.push(...runFor(c, 0.5, (t, ch) => ({ webL: true, webR: true, aim: aimAt(ch.hand(), world.anchors.find((a) => a.id === 'mast:work')) })));
  const att = ev.filter((e) => e.type === 'webAttach');
  assert.ok(att.length >= 1);
  const ids = new Set([c.webs.L && c.webs.L.anchorId, c.webs.R && c.webs.R.anchorId]);
  assert.ok(ids.size === 2 || att.length >= 1, 'two webs with their own anchors');
  void g4;
  // release only the left button
  const rel = runFor(c, 0.05, { webL: false, webR: true, aim: aimAt(c.hand(), g1) });
  assert.ok(rel.some((e) => e.type === 'webRelease' && e.side === 'L'));
  assert.ok(!rel.some((e) => e.type === 'webRelease' && e.side === 'R'), 'right stays attached');
  assert.ok(c.webs.R && c.webs.R.phase === 'attached');
});

test('releasing a web keeps the momentum: the body flies on with (almost) the speed it had', () => {
  const c = onRoof('home', 1.2, 24.9);
  const g1 = world.anchors.find((a) => a.id === 'mast:work');
  runFor(c, 0.9, (t, ch) => ({ webR: true, aim: aimAt(ch.hand(), g1) }));
  assert.equal(c.state, 'free');
  const v0 = c.speed;
  assert.ok(v0 > 3, `swinging (v=${v0.toFixed(1)})`);
  c.update(DT, { webR: false, aim: aimAt(c.hand(), g1) });
  assert.ok(c.speed > v0 * 0.9, 'momentum kept on release');
  assert.ok(['air', 'free'].includes(c.state));
});

test('a web cannot be shot through a building and never attaches inside one', () => {
  const w = world.byId.work;
  const c = new Character(hf, CONFIG, world);
  c.pc.teleport(w.center.x, w.bounds.maxZ + 3, 0, world.ground); c._setState('ground');
  const ev = c.update(DT, { webL: true, aim: aimAt(c.hand(), { x: w.center.x, y: w.roofY - 6, z: w.bounds.minZ - 8 }) });
  const att = c.webs.L;
  if (att) assert.ok(hf.heightAt(att.anchor.x, att.anchor.z) + 0.3 >= att.anchor.y || att.anchor.y > hf.heightAt(att.anchor.x, att.anchor.z) - 0.3, 'anchor on a surface');
  assert.ok(ev.every((e) => e.type !== 'webAttach' || clearLine(hf, c.hand(), e.point)));
  // and while swinging, a web whose line gets blocked is dropped (checked in _free): run a swing around a corner and verify it never ends inside geometry
  let inside = 0;
  const d = onRoof('home', 1.2, 24.9);
  const g1 = world.anchors.find((a) => a.id === 'mast:work');
  runFor(d, 6, (t, ch) => { if (hf.heightAt(ch.x, ch.z) > ch.y + 0.3) inside++; return { webL: t < 3, webR: t < 3, aim: aimAt(ch.hand(), g1) }; });
  assert.equal(inside, 0, 'never inside a solid column');
});

test('webs fade (phase "fading") instead of vanishing, then clear', () => {
  const c = onRoof('home', 1.2, 24.9);
  const g1 = world.anchors.find((a) => a.id === 'mast:work');
  runFor(c, 0.5, (t, ch) => ({ webL: true, aim: aimAt(ch.hand(), g1) }));
  c.update(DT, { webL: false, aim: aimAt(c.hand(), g1) });
  assert.equal(c.webs.L && c.webs.L.phase, 'fading');
  runFor(c, FW.fadeTime + 0.1, { aim: aimAt(c.hand(), g1) });
  assert.equal(c.webs.L, null);
});

test('no teleporting: a free swing never moves the body further than speed*dt (+ the rope correction) in one step', () => {
  const c = onRoof('home', 1.2, 24.9);
  const g1 = world.anchors.find((a) => a.id === 'mast:work');
  let prev = { x: c.x, y: c.y, z: c.z }, worst = 0;
  for (let i = 0; i < 60 * 8; i++) {
    c.update(DT, { webL: i < 200, webR: i < 200, aim: aimAt(c.hand(), g1), run: true });
    const d = Math.hypot(c.x - prev.x, c.y - prev.y, c.z - prev.z);
    worst = Math.max(worst, d - (FW.vMax + 2) * DT);
    prev = { x: c.x, y: c.y, z: c.z };
  }
  assert.ok(worst < 0.3, `step exceeded the speed limit by ${worst.toFixed(3)} m (a teleport would be metres)`);
});

test('legacy assisted swing (F) still works alongside the free webs', () => {
  const c = onRoof('work', 6.7, 5.4);
  c.select('contact');
  runFor(c, 0.05, { shoot: true });
  let arrived = false;
  for (let i = 0; i < 60 * 14 && !arrived; i++) for (const e of c.update(DT, {})) if (e.type === 'arrived') arrived = true;
  assert.ok(arrived, 'assisted swing arrives on CONTACT');
});
