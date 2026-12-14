import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { ChaseCamera, IntroTimeline, cameraBlocked, safeBoom } from '../src/game/chaseCamera.js';
import { buildWorld, landingPoint } from '../src/game/buildings.js';
import { Character } from '../src/game/character.js';
import { Heightfield } from '../src/game/heightfield.js';
import { buildHeightfield } from './glbHelper.mjs';

const C = CONFIG.camera;
const DT = 1 / 60;
const { hf } = buildHeightfield(CONFIG);
const world = buildWorld(hf, CONFIG);
const open = { heightAt: () => -Infinity }; // empty sky

const tgtOf = (c, swinging = false) => ({ x: c.x, y: c.y, z: c.z, heading: c.heading, speed: c.speed, swinging });
const behindAngle = (cam, tgt) => { // angle between (target - camera) horizontal and the heading
  const dx = tgt.x - cam.position.x, dz = tgt.z - cam.position.z;
  const a = Math.atan2(dx, dz);
  return Math.abs(Math.atan2(Math.sin(a - tgt.heading), Math.cos(a - tgt.heading)));
};

test('the camera sits BEHIND the character (looking along its heading), for any heading', () => {
  for (const h of [0, 0.7, Math.PI / 2, 2.5, Math.PI, -2.0, -Math.PI / 2]) {
    const cam = new ChaseCamera(C, CONFIG.swing);
    const t = { x: 10, y: 5, z: -3, heading: h, speed: 0, swinging: false };
    const p = cam.snapTo(t, open);
    assert.ok(behindAngle(p, t) < 1e-6, `heading ${h}`);
    assert.ok(Math.hypot(p.position.x - t.x, p.position.z - t.z) > C.distance - 0.01, 'at the configured distance');
    assert.ok(p.position.y > t.y + C.pivotHeight, 'above and behind');
    // the look target is AHEAD of the character: the character's back is between camera and destination
    const f = { x: Math.sin(h), z: Math.cos(h) };
    assert.ok((p.lookAt.x - t.x) * f.x + (p.lookAt.z - t.z) * f.z > 1, 'looks ahead of the character');
  }
});

test('no orbit unless the user takes the camera: the automatic follow always settles behind the heading', () => {
  const cam = new ChaseCamera(C, CONFIG.swing);
  const t = { x: 0, y: 5, z: 0, heading: 1.0, speed: 0, swinging: false };
  cam.snapTo(t, open);
  for (let i = 0; i < 300; i++) cam.update(DT, t, open);
  assert.ok(behindAngle(cam.pose(), t) < 0.01, 'settles exactly behind the heading');
  assert.equal(typeof cam.look, 'object');
  assert.equal(cam.manual, false, 'automatic follow is the default');
});

test('camera follows turns smoothly: lag, no flipping across the +-PI seam, bounded angular speed', () => {
  const cam = new ChaseCamera(C, CONFIG.swing);
  const t = { x: 0, y: 5, z: 0, heading: Math.PI - 0.3, speed: 0, swinging: false };
  cam.snapTo(t, open);
  let prevYaw = cam.yaw, maxStep = 0, sawLag = false;
  for (let i = 0; i < 240; i++) {
    t.heading += 2.3 * DT; // steering left through the seam at +PI
    if (t.heading > Math.PI) t.heading -= 2 * Math.PI;
    cam.update(DT, t, open);
    let d = cam.yaw - prevYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    maxStep = Math.max(maxStep, Math.abs(d));
    if (behindAngle(cam.pose(), t) > 0.05) sawLag = true;
    prevYaw = cam.yaw;
  }
  assert.ok(maxStep < 0.06, `largest per-frame yaw change ${maxStep}`);
  assert.ok(sawLag, 'the camera visibly lags the turn');
  // steady-state lag at SUSTAINED full steering = yaw follow (2.3/5) + position follow (2.3/9) ~ 0.72 rad
  assert.ok(behindAngle(cam.pose(), t) < 0.85, `lag at full steering ${behindAngle(cam.pose(), t)} rad`);
  for (let i = 0; i < 90; i++) cam.update(DT, t, open); // steering stops: the camera catches up
  assert.ok(behindAngle(cam.pose(), t) < 0.02, 'fully behind again after 1.5 s');
});

test('swinging: wider FOV with speed, longer boom, then returns to the normal camera after landing', () => {
  const cam = new ChaseCamera(C, CONFIG.swing);
  const t = { x: 0, y: 40, z: 0, heading: 0, speed: 0, swinging: false };
  cam.snapTo(t, open);
  const base = cam.fov;
  t.swinging = true; t.speed = CONFIG.swing.vMax;
  for (let i = 0; i < 240; i++) cam.update(DT, t, open);
  assert.ok(cam.fov > base + C.fovSwingBoost * 0.9, `fov ${cam.fov}`);
  assert.ok(Math.hypot(cam.pos.x - t.x, cam.pos.z - t.z) > C.distance + 2, 'pulled back for the swing');
  t.swinging = false; t.speed = 0;
  for (let i = 0; i < 600; i++) cam.update(DT, t, open);
  assert.ok(Math.abs(cam.fov - base) < 0.05, 'FOV restored');
  assert.ok(Math.abs(Math.hypot(cam.pos.x - t.x, cam.pos.z - t.z) - C.distance) < 0.1, 'distance restored');
});

test('shake: only when kicked, decays to nothing', () => {
  const cam = new ChaseCamera(C, CONFIG.swing);
  const t = { x: 0, y: 5, z: 0, heading: 0, speed: 0, swinging: false };
  cam.snapTo(t, open);
  const rest = cam.update(DT, t, open).position;
  for (let i = 0; i < 60; i++) { const p = cam.update(DT, t, open).position; assert.ok(Math.hypot(p.x - rest.x, p.y - rest.y, p.z - rest.z) < 1e-6, 'no shake unprovoked'); }
  cam.kick(1);
  let max = 0;
  for (let i = 0; i < 20; i++) { const p = cam.update(DT, t, open).position; max = Math.max(max, Math.hypot(p.x - rest.x, p.y - rest.y, p.z - rest.z)); }
  assert.ok(max > 0.02, `shake amplitude ${max}`);
  for (let i = 0; i < 300; i++) cam.update(DT, t, open);
  const end = cam.update(DT, t, open).position;
  assert.ok(Math.hypot(end.x - rest.x, end.y - rest.y, end.z - rest.z) < 0.01, 'settled');
});

test('camera never ends up inside a building: seated, on every roof, and throughout every swing', () => {
  // the home roof: the boom runs out beyond the roof's south edge into open air
  {
    const c = new Character(hf, CONFIG, world);
    const cam = new ChaseCamera(C, CONFIG.swing);
    const p = cam.snapTo(tgtOf(c), hf);
    assert.ok(!cameraBlocked(hf, p.position.x, p.position.y, p.position.z, 0), 'seated start pose is clear');
  }
  let samples = 0;
  for (const b of world.buildings) {
    const c = new Character(hf, CONFIG, world);
    c.select(b.id);
    const cam = new ChaseCamera(C, CONFIG.swing);
    cam.snapTo(tgtOf(c), hf);
    let first = true;
    for (let i = 0; i < 60 * 9; i++) {
      c.update(DT, { shoot: first }); first = false;
      const p = cam.update(DT, tgtOf(c, c.state === 'swing' || c.state === 'shoot' || c.state === 'arrive'), hf);
      const h = hf.heightAt(p.position.x, p.position.z);
      assert.ok(!(h > p.position.y + 0.06), `-> ${b.id} t=${(i * DT).toFixed(2)}: camera inside geometry (surface ${h.toFixed(1)} > y ${p.position.y.toFixed(1)})`);
      samples++;
    }
  }
  assert.ok(samples > 2000);
});

test('boom collision: pulled in when a tower is behind the player, snaps in, eases back out', () => {
  const b = world.byId.projects;
  // player on the street 1 m in front of the tower's south face, facing south (away): camera boom points INTO the tower
  const t = { x: b.center.x, y: world.ground, z: b.bounds.maxZ + 1.0, heading: 0, speed: 0, swinging: false };
  const cam = new ChaseCamera(C, CONFIG.swing);
  const p = cam.snapTo(t, hf);
  assert.ok(Math.hypot(p.position.x - t.x, p.position.z - t.z) < 1.0, 'boom shortened to fit before the wall');
  assert.ok(!cameraBlocked(hf, p.position.x, p.position.y, p.position.z, 0));
  // turn around (face the tower): the camera now has the whole street behind it and eases back out
  t.heading = Math.PI;
  for (let i = 0; i < 300; i++) cam.update(DT, t, hf);
  assert.ok(Math.abs(Math.hypot(cam.pos.x - t.x, cam.pos.z - t.z) - C.distance) < 0.3, 'back to full distance');
});

test('boom collision property test: 3000 random placements, camera never inside geometry', () => {
  let seed = 5;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let pulled = 0, n = 0;
  for (let k = 0; k < 3000; k++) {
    const x = hf.minX + rnd() * (hf.maxX - hf.minX), z = hf.minZ + rnd() * (hf.maxZ - hf.minZ);
    const surface = hf.heightAt(x, z);
    if (!(surface > -Infinity)) continue;
    const t = { x, y: surface + rnd() * 3, z, heading: rnd() * 6.28 - 3.14, speed: 0, swinging: rnd() < 0.3 };
    const cam = new ChaseCamera(C, CONFIG.swing);
    const p = cam.snapTo(t, hf);
    n++;
    const full = Math.hypot(C.distance, C.height);
    if (Math.hypot(p.position.x - t.x, p.position.y - (t.y + C.pivotHeight), p.position.z - t.z) < full - 0.1) pulled++;
    for (let s = 0.1; s <= 1.0001; s += 0.1) {
      const px = t.x + (p.position.x - t.x) * s, py = t.y + C.pivotHeight + (p.position.y - t.y - C.pivotHeight) * s, pz = t.z + (p.position.z - t.z) * s;
      const h = hf.heightAt(px, pz);
      assert.ok(!(h > py + 0.06 && h > t.y + 0.5), `inside geometry (surface ${h.toFixed(2)} > ${py.toFixed(2)})`);
    }
  }
  assert.ok(n > 1500 && pulled > 100, `n=${n} pulled=${pulled}`);
});

test('regression: against a wall with the boom pointing in, the camera collapses to the head (never onto the roof)', () => {
  const b = world.byId.projects;
  const t = { x: b.center.x, y: world.ground, z: b.bounds.maxZ + CONFIG.player.radius + 0.02, heading: 0, speed: 0, swinging: false };
  const p = new ChaseCamera(C, CONFIG.swing).snapTo(t, hf);
  assert.ok(p.position.y < t.y + 5, `camera y ${p.position.y} (roof ${b.roofY})`);
});

test('regression: walking along a wall does not collapse the boom', () => {
  const w = new Heightfield({ minX: -30, minZ: -30, maxX: 30, maxZ: 30, cell: 0.1 });
  w.addTriangles([-30, 0, -30, 30, 0, -30, -30, 0, 30, 30, 0, 30], [0, 1, 2, 1, 3, 2]);
  w.addTriangles([10, 20, -30, 11, 20, -30, 10, 20, 30, 11, 20, 30], [0, 1, 2, 1, 3, 2]);
  // player hugging the wall (x = 9.66), walking along it: camera behind runs parallel to the wall
  const t = { x: 10 - CONFIG.player.radius - 0.02, y: 0, z: 0, heading: 0, speed: 0, swinging: false };
  const cam = new ChaseCamera(C, CONFIG.swing);
  const p = cam.snapTo(t, w);
  assert.ok(Math.abs(Math.hypot(p.position.x - t.x, p.position.z - t.z) - C.distance) < 0.05, 'full boom length');
});

// ---------------------------------------------------------------------------------------------
test('cinematic intro: starts on an establishing shot, ends EXACTLY on the gameplay camera, no pop on hand-off', () => {
  const c = new Character(hf, CONFIG, world);
  const cam = new ChaseCamera(C, CONFIG.swing);
  const play = cam.snapTo(tgtOf(c), hf);
  const intro = new IntroTimeline(play, {
    seat: world.home.seat,
    cityCenter: { x: 0, y: world.ground, z: 0 },
    towers: world.buildings.map((b) => ({ x: b.center.x, y: b.roofY, z: b.center.z })),
  }, 9);
  const first = intro.pose();
  assert.ok(first.position.y > 60, 'high establishing shot');
  assert.ok(Math.hypot(first.position.x - play.position.x, first.position.z - play.position.z) > 60, 'far from the rooftop');
  let prev = first, maxJump = 0, maxFovJump = 0;
  while (!intro.done) {
    const p = intro.update(DT);
    maxJump = Math.max(maxJump, Math.hypot(p.position.x - prev.position.x, p.position.y - prev.position.y, p.position.z - prev.position.z));
    maxFovJump = Math.max(maxFovJump, Math.abs(p.fov - prev.fov));
    prev = p;
  }
  const last = intro.pose();
  for (const k of ['x', 'y', 'z']) {
    assert.ok(Math.abs(last.position[k] - play.position[k]) < 1e-6, `end position ${k}`);
    assert.ok(Math.abs(last.lookAt[k] - play.lookAt[k]) < 1e-6, `end lookAt ${k}`);
  }
  assert.ok(Math.abs(last.fov - play.fov) < 1e-9);
  assert.ok(maxJump < 2.5, `largest per-frame camera move ${maxJump} (smooth)`);
  assert.ok(maxFovJump < 0.3);
  // hand-off: the first gameplay frame is where the intro ended
  const next = cam.update(DT, tgtOf(c), hf);
  assert.ok(Math.hypot(next.position.x - last.position.x, next.position.y - last.position.y, next.position.z - last.position.z) < 0.05, 'no pop');
});

test('intro can be skipped at any time and lands on the gameplay pose; it plays once', () => {
  const c = new Character(hf, CONFIG, world);
  const play = new ChaseCamera(C, CONFIG.swing).snapTo(tgtOf(c), hf);
  const mk = () => new IntroTimeline(play, { seat: world.home.seat, cityCenter: { x: 0, y: 0, z: 0 }, towers: [{ x: 0, y: 40, z: 0 }] }, 9);
  const i = mk();
  for (let k = 0; k < 120; k++) i.update(DT);
  assert.equal(i.done, false);
  const p = i.skip();
  assert.equal(i.done, true);
  assert.ok(Math.hypot(p.position.x - play.position.x, p.position.y - play.position.y, p.position.z - play.position.z) < 1e-6);
  i.update(DT);
  assert.equal(i.done, true, 'stays done');
});

test('intro camera path stays clear of every building', () => {
  const c = new Character(hf, CONFIG, world);
  const play = new ChaseCamera(C, CONFIG.swing).snapTo(tgtOf(c), hf);
  const intro = new IntroTimeline(play, {
    seat: world.home.seat, cityCenter: { x: 0, y: world.ground, z: 0 },
    towers: world.buildings.map((b) => ({ x: b.center.x, y: b.roofY, z: b.center.z })),
  }, 9);
  while (!intro.done) {
    const p = intro.update(DT).position;
    const h = hf.heightAt(p.x, p.z);
    assert.ok(!(h > p.y - 0.5), `intro camera inside / touching a building at t=${intro.t.toFixed(2)}: surface ${h} vs y ${p.y}`);
  }
});

test('safeBoom: exact desired length is tested (no 0.15 m quantisation)', () => {
  const dir = { x: 1, y: 0, z: 0 };
  assert.equal(safeBoom(open, { x: 0, y: 5, z: 0 }, dir, 6.5, 0.25), 6.5);
});
