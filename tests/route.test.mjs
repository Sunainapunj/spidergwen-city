import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { buildWorld } from '../src/game/buildings.js';
import { Character } from '../src/game/character.js';
import { HOPS, routeTo, nextObjective } from '../src/game/objective.js';
import { TOKENS } from '../src/game/tokenData.js';
import { Cinematic, blendCamera, T, HANDOFF, BODY_PIVOT, HANG_BELOW_HAND } from '../src/game/cinematic.js';
import { pickQuality } from '../src/game/quality.js';
import { buildHeightfield } from './glbHelper.mjs';

const { hf } = buildHeightfield(CONFIG);
const world = buildWorld(hf, CONFIG);
const B = (id) => (id === 'home' ? world.home : world.byId[id]);
const DT = 1 / 60;

// ------------------------------------------------------------------------------ the route ------------------------------------------------
test('route: intermediate buildings exist, are tall enough to be seen but lower than the four destinations, and never overlap geometry', () => {
  const nb = world.route.buildings.filter((b) => b.isNew);
  assert.ok(nb.length >= 6, `${nb.length} new buildings`);
  for (const b of nb) {
    assert.ok(b.roofY < world.home.roofY - 4, `${b.id} is lower than the start roof (so the four towers stay the landmarks)`);
    assert.ok(b.roofY > world.ground + 6);
    for (const q of world.buildings) {
      const sep = Math.max(b.minX - q.bounds.maxX, q.bounds.minX - b.maxX, b.minZ - q.bounds.maxZ, q.bounds.minZ - b.maxZ);
      assert.ok(sep > 1.5, `${b.id} is ${sep.toFixed(1)} m from ${q.id}`);
    }
  }
  assert.ok(new Set(nb.map((b) => b.roofY.toFixed(1))).size >= 4, 'varied heights');
});

test('route: no poles anywhere: the only web anchors are the four rooftop billboards', () => {
  assert.equal(world.route.gantries.length, 0, 'no gantries');
  assert.equal(world.route.antennae.length, 0, 'no antennae');
  assert.deepEqual(world.anchors.map((a) => a.id).sort(), ['mast:about', 'mast:contact', 'mast:projects', 'mast:work']);
  for (const a of world.anchors) assert.equal(world.byId[a.buildingId].mast.kind, 'billboard');
});

test('route: the start roof has no launch pole (only the stand point is kept)', () => {
  const L = world.route.launch;
  assert.ok(L && L.stand);
  assert.ok(hf.heightAt(L.pole.x, L.pole.z) < world.home.roofY + 0.05, 'nothing solid where the pole used to be');
  assert.ok(!world.anchors.some((a) => a.id === 'pole:launch'));
});

// A scripted bot: stand at the edge of roof `from`, fire a RIGHT web at the gantry, release when close to `to` (same policy family the generator uses)
function hop(from, to, via, relD, minVy, back) {
  const a = B(from), b = B(to), c = new Character(hf, CONFIG, world);
  // aim like a player: at the target tower's near wall, just under its roof edge (webs stick to facades)
  const bb = b.bounds, cx = Math.min(bb.maxX, Math.max(bb.minX, a.center.x)), cz = Math.min(bb.maxZ, Math.max(bb.minZ, a.center.z));
  const A = via === 'wall' ? { x: cx + Math.sign(cx - b.center.x) * 0.02, y: b.roofY - 1.5, z: cz + Math.sign(cz - b.center.z) * 0.02 }
    : world.anchors.find((x) => x.id === via); // or the tower's billboard (best between towers of the same height)
  const dx = A.x - a.center.x, dz = A.z - a.center.z, l = Math.hypot(dx, dz), o = a.halfSize - back;
  try { c.pc.teleport(a.center.x + (dx / l) * o, a.center.z + (dz / l) * o, 0, a.roofY); } catch { return false; } // on a billboard leg: try another start
  c._setState('ground');
  let rel = false;
  for (let i = 0; i < 60 * 12; i++) {
    const h = c.hand(), d = { x: A.x - h.x, y: A.y - h.y, z: A.z - h.z }, len = Math.hypot(d.x, d.y, d.z);
    const dist = Math.hypot(c.x - b.center.x, c.z - b.center.z);
    if (!rel && c.attachedCount() > 0 && c.pc.vy > minVy && dist < relD) rel = true;
    c.update(DT, { webR: !rel, aim: { ox: h.x, oy: h.y, oz: h.z, dx: d.x / len, dy: d.y / len, dz: d.z / len }, run: true });
    if (c.state === 'landing' || c.state === 'ground') return c.currentBuildingId === to;
    if (c.state === 'wall') { // swung into a wall: fine if it is the target tower (she crawls up it, as in a Spider-Man game)
      const m = 1.2, B2 = b.bounds;
      return c.x > B2.minX - m && c.x < B2.maxX + m && c.z > B2.minZ - m && c.z < B2.maxZ + m;
    }
  }
  return false;
}
test('ROUTE FEASIBILITY: every hop of the destination graph can be swung with real rope physics: the bot lands on the roof or catches the tower wall and crawls up (towers are taller than the start)', () => {
  for (const h of HOPS) {
    // the longest hops (to contact, 32-48 m) are two-swing trips for a player; web travel (F) does them in one go and
    // tests/character.test.mjs 'ALL routes arrive' covers them with real physics
    if (Math.hypot(B(h.from).center.x - B(h.to).center.x, B(h.from).center.z - B(h.to).center.z) > 32) continue;
    let ok = false;
    for (const aim of [h.via, 'wall']) for (const relD of [12, 10, 8, 6, 4]) for (const minVy of [-2, 0]) for (const back of [0.4, 0.8, 1.3, 1.8]) { if (!ok && hop(h.from, h.to, aim, relD, minVy, back)) ok = true; }
    assert.ok(ok, `no working swing for ${h.from} -> ${h.to}`);
  }
});

test('objective: shortest hop path, and the next anchor to aim at', () => {
  assert.deepEqual(routeTo('home', 'work').map((h) => h.to), ['work']);
  assert.deepEqual(routeTo('home', 'about').map((h) => h.to), ['about']); // one direct swing to every tower
  assert.deepEqual(routeTo('work', 'work'), []);
  assert.equal(routeTo('home', 'nowhere'), null);
  assert.equal(nextObjective('home', 'contact').anchorId, 'mast:contact');
  assert.equal(nextObjective('work', 'contact').anchorId, 'mast:contact');
  assert.equal(nextObjective('contact', 'contact').remaining, 0);
  // every destination is reachable from the start
  for (const b of world.buildings) assert.ok(routeTo('home', b.id), `${b.id} reachable`);
});

test('tokens: positions are in open air, on the swing arcs, inside the city', () => {
  assert.ok(TOKENS.length >= 8);
  for (const t of TOKENS) {
    assert.ok(hf.heightAt(t.x, t.z) < t.y - 0.5, `${t.id} is not inside a building`);
    assert.ok(t.y > world.ground + 4, `${t.id} is above street level`);
    assert.ok(Math.abs(t.x) < 45 && Math.abs(t.z) < 45);
  }
  assert.equal(new Set(TOKENS.map((t) => t.id)).size, TOKENS.length);
});

// ------------------------------------------------------------------------------ cinematic --------------------------------------------------
function runCine() {
  const L = world.route.launch;
  const cin = new Cinematic({ stand: L.stand, heading: L.heading, grab: L.grab });
  const frames = [];
  for (let i = 0; i < 60 * 14; i++) { const f = cin.update(DT); frames.push(f); if (f.control) break; }
  return { cin, frames, L };
}
test('cinematic: phases run in order and control returns', () => {
  const { frames } = runCine();
  const order = [...new Set(frames.map((f) => f.phase))];
  assert.deepEqual(order, ['approach', 'crouch', 'leap', 'hang', 'drop', 'land']);
  assert.ok(frames[frames.length - 1].control);
  const ev = frames.flatMap((f) => f.events);
  assert.deepEqual(ev, ['crouch', 'leap', 'grab', 'release', 'land']);
});

test('cinematic: no teleporting (body centre moves < 0.5 m per frame), feet never below the roof, never inside the pole', () => {
  const { frames, L } = runCine();
  let prev = frames[0].center, worst = 0;
  for (const f of frames) {
    worst = Math.max(worst, Math.hypot(f.center.x - prev.x, f.center.y - prev.y, f.center.z - prev.z));
    prev = f.center;
    if (f.flip === 0 || f.phase !== 'leap') assert.ok(f.center.y - BODY_PIVOT >= L.stand.y - 0.01, `feet below the roof at t=${f.t.toFixed(2)}: ${(f.center.y - BODY_PIVOT).toFixed(2)}`);
    if (f.t > T.grab) assert.ok(Math.hypot(f.center.x - L.pole.x, f.center.z - L.pole.z) >= 0.44, `body inside the pole at t=${f.t.toFixed(2)}`);
  }
  assert.ok(worst < 0.5, `largest per-frame jump ${worst.toFixed(2)} m`);
});

test('cinematic: she hangs by the hands exactly at the grab point (body centre one arm-length below), and lands where control starts', () => {
  const { frames, L, cin } = runCine();
  const hang = frames.find((f) => f.phase === 'hang' && f.t > T.grab + 2);
  assert.ok(Math.abs(hang.center.y - (L.grab.y - HANG_BELOW_HAND)) < 0.35, 'hangs below the grab point');
  assert.equal(hang.grabW, 1);
  const last = frames[frames.length - 1];
  assert.ok(Math.hypot(last.center.x - cin.landing.x, last.center.z - cin.landing.z) < 1e-6);
  assert.ok(Math.abs(last.center.y - BODY_PIVOT - cin.landing.y) < 1e-6, 'feet exactly on the roof at hand-off');
  // the drop point is free standing room (not solid, on the roof)
  assert.ok(Math.abs(hf.heightAt(cin.landing.x, cin.landing.z) - world.home.roofY) < 0.05);
});

test('cinematic: the leap makes one full forward flip', () => {
  const { frames } = runCine();
  const leap = frames.filter((f) => f.phase === 'leap');
  assert.ok(leap[0].flip < 0.2);
  assert.ok(Math.abs(leap[leap.length - 1].flip - Math.PI * 2) < 0.3, 'completes a full turn by the grab');
});

test('cinematic camera: smooth (no cuts), above the focus when wide, close-up at the grab, and the hand-off blends exactly', () => {
  const { frames } = runCine();
  let prev = frames[0].cam.position, worst = 0;
  for (const f of frames) { worst = Math.max(worst, Math.hypot(f.cam.position.x - prev.x, f.cam.position.y - prev.y, f.cam.position.z - prev.z)); prev = f.cam.position; }
  assert.ok(worst < 1.0, `camera moved ${worst.toFixed(2)} m in one frame`);
  const dist = (f) => Math.hypot(f.cam.position.x - f.cam.lookAt.x, f.cam.position.y - f.cam.lookAt.y, f.cam.position.z - f.cam.lookAt.z);
  const wide = Math.max(...frames.map(dist)), close = Math.min(...frames.filter((f) => f.t > T.grab).map(dist));
  assert.ok(wide > 10 && close < 3.2, `shots range from wide (${wide.toFixed(1)} m) to close-up (${close.toFixed(1)} m)`);
  const a = { position: { x: 0, y: 0, z: 0 }, lookAt: { x: 0, y: 0, z: 1 }, fov: 50 }, b = { position: { x: 10, y: 4, z: 2 }, lookAt: { x: 0, y: 1, z: 5 }, fov: 60 };
  assert.deepEqual(blendCamera(a, b, 0), a);
  assert.deepEqual(blendCamera(a, b, 1), b);
  const mid = blendCamera(a, b, 0.5);
  assert.ok(mid.position.x > 0 && mid.position.x < 10 && mid.fov > 50 && mid.fov < 60);
  assert.ok(HANDOFF > 0.5);
});

test('cinematic: skip jumps straight to the hand-off state without breaking the sequence', () => {
  const L = world.route.launch;
  const cin = new Cinematic({ stand: L.stand, heading: L.heading, grab: L.grab });
  cin.update(DT); cin.update(DT);
  cin.skip();
  const f = cin.update(DT);
  assert.ok(f.control && cin.done);
});

// ------------------------------------------------------------------------------ quality tier ---------------------------------------------
test('quality tier: desktop is high, phones are low (fewer layers / particles / no shadows, capped pixel ratio); ?q= overrides', () => {
  const hi = pickQuality({ width: 1600, dpr: 2 }), lo = pickQuality({ coarsePointer: true, width: 390, dpr: 3 });
  assert.equal(hi.tier, 'high'); assert.equal(lo.tier, 'low');
  assert.ok(lo.fogLayers < hi.fogLayers && lo.particles < hi.particles && lo.skylineCount < hi.skylineCount);
  assert.equal(lo.shadows, false); assert.equal(hi.shadows, true);
  assert.ok(lo.pixelRatio <= 1.5 && hi.pixelRatio <= 2);
  assert.equal(pickQuality({ search: '?q=low', width: 1600 }).tier, 'low');
  assert.equal(pickQuality({ search: '?q=high', coarsePointer: true }).tier, 'high');
});
