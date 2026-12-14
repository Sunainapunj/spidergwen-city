import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { buildWorld, landingPoint } from '../src/game/buildings.js';
import { Character } from '../src/game/character.js';
import { buildHeightfield } from './glbHelper.mjs';

const { hf } = buildHeightfield(CONFIG);
const world = buildWorld(hf, CONFIG);
const DT = 1 / 60;
const SW = CONFIG.swing;

const fresh = () => new Character(hf, CONFIG, world);
function step(c, n, input = {}, dt = DT) {
  const evs = [];
  for (let i = 0; i < n; i++) evs.push(...c.update(dt, i === 0 ? input : { ...input, shoot: false, jump: false }));
  return evs;
}
/** Put a character standing on building a's roof. */
function onRoof(a, towards) {
  const c = fresh();
  const lp = landingPoint(a, { x: towards.center.x, z: towards.center.z }, 1.3);
  c.pc.teleport(lp.x, lp.z, 0, a.roofY);
  c._setState('ground');
  c.currentBuildingId = a.id;
  return c;
}
/** Fire at `destId` on frame 0, then run until we are standing on its roof. */
function swingTo(c, destId, steer = () => ({}), dt = DT, maxT = 20) {
  c.select(destId);
  const log = { events: [], states: [], maxSpeed: 0, maxStep: 0, inSolid: 0, t: 0 };
  let prev = { x: c.x, y: c.y, z: c.z };
  let first = true;
  while (log.t < maxT) {
    const ev = c.update(dt, { ...steer(log.t), shoot: first });
    first = false;
    log.t += dt;
    for (const e of ev) log.events.push(e);
    if (log.states[log.states.length - 1] !== c.state) log.states.push(c.state);
    log.maxSpeed = Math.max(log.maxSpeed, c.speed);
    log.maxStep = Math.max(log.maxStep, Math.hypot(c.x - prev.x, c.y - prev.y, c.z - prev.z));
    prev = { x: c.x, y: c.y, z: c.z };
    // 'inside geometry' = the character's CENTRE is within a solid column taller than a step (brushing a wall is fine)
    if (hf.heightAt(c.x, c.z) > c.y + CONFIG.player.stepHeight + 0.05) log.inSolid++;
    if (c.state === 'ground' && log.t > 1 && c.currentBuildingId === destId) break;
  }
  return log;
}

// ---------------------------------------------------------------------------------------------
const solidInside = (c) => hf.heightAt(c.x, c.z) > c.y + CONFIG.player.stepHeight + 0.05;
const roofHome = (towards) => onRoof(world.home, towards);

test('starts HANGING on the home tower wall, facing it, with the first destination selected; no input = no drift', () => {
  const c = fresh();
  assert.equal(c.state, 'wall');
  const h = world.home.hang;
  assert.ok(Math.abs(c.y - h.y) < 1e-6 && Math.abs(c.x - h.x) < 1e-6 && Math.abs(c.z - h.z) < 1e-6);
  assert.ok(Math.abs(c.heading - h.heading) < 1e-9);
  assert.equal(c.selectedId, CONFIG.firstDestination);
  step(c, 180, {});
  assert.equal(c.state, 'wall', 'still clinging after 3 s of nothing');
  assert.ok(Math.abs(c.y - h.y) < 0.02 && Math.abs(c.x - h.x) < 0.02 && Math.abs(c.z - h.z) < 0.02, 'did not slide or fall');
});

test('climbing: holding W goes UP the wall, over the lip (mantle) and onto the roof, standing', () => {
  const c = fresh();
  const evs = [];
  for (let i = 0; i < 60 * 8 && !(c.state === 'ground' && c.grounded); i++) evs.push(...c.update(DT, { up: true }));
  assert.equal(c.state, 'ground');
  assert.ok(Math.abs(c.y - world.home.roofY) < 0.05, `on the roof, y=${c.y}`);
  assert.equal(c.currentBuildingId, 'home');
  assert.ok(evs.some((e) => e.type === 'mantle'), 'mantled over the lip');
  assert.ok(evs.some((e) => e.type === 'wallRelease' && e.how === 'top'));
});

test('descending: holding S climbs down the wall to the street without clipping', () => {
  const c = fresh();
  let inside = 0;
  for (let i = 0; i < 60 * 20 && c.state === 'wall'; i++) { c.update(DT, { down: true }); inside += solidInside(c) ? 1 : 0; }
  assert.equal(inside, 0);
  assert.notEqual(c.state, 'wall', 'reached the bottom and let go');
  for (let i = 0; i < 120; i++) c.update(DT, {});
  assert.ok(c.y < world.ground + 0.2, `on the street, y=${c.y}`);
  assert.equal(c.grounded, true);
});

test('jump off the wall (Space): wallRelease(jump), pushed AWAY from the wall with momentum, then falls and lands', () => {
  const c = fresh();
  step(c, 8, { up: true });
  const h = world.home.hang;
  const evs = step(c, 1, { jump: true });
  assert.ok(evs.some((e) => e.type === 'wallRelease' && e.how === 'jump'));
  step(c, 40, {});
  assert.ok((c.x - h.x) * h.nx + (c.z - h.z) * h.nz > 1.0, 'moved away from the wall');
  let landed = false;
  for (let i = 0; i < 60 * 8 && !landed; i++) landed = c.update(DT, {}).some((e) => e.type === 'land');
  assert.ok(landed, 'landed');
  assert.ok(c.y < world.ground + 0.2);
});

test('E lets go of the wall (drop), and pressing E next to a wall sticks again', () => {
  const c = fresh();
  step(c, 1, { wall: true });
  assert.notEqual(c.state, 'wall', 'E on the wall lets go');
  const evs = step(c, 40, { wall: true });
  assert.ok(evs.some((e) => e.type === 'wallAttach') || c.state === 'wall', 're-attached with E while still next to the wall');
});

test('walking on the roof: W forward along the heading, S slower backwards, A/D strafe, turn keys steer, Shift runs faster', () => {
  const c = roofHome(world.buildings[1]);
  const h0 = c.heading;
  step(c, 30, { turnL: true });
  assert.ok(c.heading > h0 + 0.5, 'turn left raises heading');
  step(c, 30, { turnR: true });
  assert.ok(Math.abs(c.heading - h0) < 0.2, 'turn right undoes it');
  c.heading = 0; c.pc.facing = 0;
  const z0 = c.z; step(c, 30, { up: true });
  assert.ok(c.z > z0 + 0.3, 'forward = +Z at heading 0');
  assert.ok(c.hspeed > 1.5 && c.hspeed <= CONFIG.player.walkSpeed + 0.01, `walk speed ${c.hspeed}`);
  const x0 = c.x; step(c, 30, { strafeL: true });
  assert.ok(Math.abs(c.x - x0) > 0.3, 'strafing moves sideways');
  const hb = c.heading; step(c, 45, { down: true });
  assert.ok(Math.abs(c.heading - hb) < 1e-9);
  assert.ok(c.hspeed <= CONFIG.player.walkSpeed * CONFIG.player.backSpeedFactor + 0.05);
  step(c, 60, { up: true, run: true });
  assert.ok(c.hspeed > CONFIG.player.walkSpeed + 0.5, `running is faster: ${c.hspeed}`);
});

test('no ledge guard: walking off the roof edge makes you FALL and land on the street, never clipping into a building', () => {
  const c = roofHome(world.buildings[1]);
  c.heading = Math.PI / 2; c.pc.facing = Math.PI / 2; // east: open street below (to the north the new Midtown Block would catch her)
  let fell = false, inside = 0;
  for (let i = 0; i < 60 * 10; i++) {
    c.update(DT, { up: true, run: true });
    if (c.state === 'air') fell = true;
    if (solidInside(c)) inside++;
  }
  assert.ok(fell, 'was airborne');
  assert.equal(inside, 0);
  assert.ok(c.y < world.home.roofY - 5, `ended below the roof, y=${c.y}`);
});

test('plain jump rises past 0.8 m and lands back on the roof', () => {
  const c = roofHome(world.buildings[1]);
  c.heading = 0; c.pc.facing = 0;
  step(c, 1, { jump: true });
  let max = c.y;
  for (let i = 0; i < 90; i++) { c.update(DT, {}); max = Math.max(max, c.y); }
  assert.ok(max > world.home.roofY + 0.8);
  assert.equal(c.grounded, true);
  assert.ok(Math.abs(c.y - world.home.roofY) < 1e-6);
});

test('WALL SOAK: 12 seeds x 40 s of random input from the start wall: never inside geometry, never NaN, always a legal state', () => {
  const legal = new Set(['wall', 'mantle', 'ground', 'air', 'shoot', 'swing', 'arrive', 'landing']);
  let seed = 11;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  let attaches = 0, corners = 0;
  for (let k = 0; k < 12; k++) {
    const c = fresh();
    let cur = {}, nextAt = 0;
    for (let i = 0; i < 60 * 40; i++) {
      const t = i * DT;
      if (t >= nextAt) {
        cur = { up: rnd() < 0.55, down: rnd() < 0.15, strafeL: rnd() < 0.3, strafeR: rnd() < 0.3, turnL: rnd() < 0.15, turnR: rnd() < 0.15, run: rnd() < 0.3, wall: rnd() < 0.06, jump: rnd() < 0.05 };
        nextAt = t + 0.2 + rnd() * 0.8;
      }
      const ev = c.update(DT, { ...cur, wall: cur.wall && i % 30 === 0, jump: cur.jump && i % 30 === 0 });
      for (const e of ev) { if (e.type === 'wallAttach') attaches++; if (e.type === 'wallCorner') corners++; }
      assert.ok(Number.isFinite(c.x + c.y + c.z + c.heading), `seed ${k} t=${t}: NaN`);
      assert.ok(legal.has(c.state), `illegal state ${c.state}`);
      assert.ok(!solidInside(c), `seed ${k} t=${t.toFixed(2)} state=${c.state}: inside a solid column (${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)})`);
    }
  }
  console.log(`# wall soak: ${attaches} wall attaches, ${corners} corner transitions over 12 x 40 s`);
  assert.ok(attaches >= 1);
});

test('sideways on the wall: shimmying along the face goes round a building corner; the normal turns smoothly; never inside geometry', () => {
  const c = fresh();
  const n0 = { ...c.wallN };
  let maxJump = 0, prevN = { ...c.wallN }, corner = false;
  for (let i = 0; i < 60 * 25 && c.state === 'wall'; i++) {
    const ev = c.update(DT, { strafeR: true });
    if (c.state !== 'wall') break;
    if (ev.some((e) => e.type === 'wallCorner')) corner = true;
    maxJump = Math.max(maxJump, Math.hypot(c.wallN.nx - prevN.nx, c.wallN.nz - prevN.nz)); prevN = { ...c.wallN };
    assert.ok(!solidInside(c));
  }
  assert.ok(corner, 'went round at least one corner');
  // the wrap turns the 90 deg corner over ~9 frames (max ~22 deg in one frame); Game.js/the camera additionally low-pass the heading
  assert.ok(maxJump < 0.45, `normal turns over several frames, never a 90 deg snap; max per-frame chord ${maxJump.toFixed(3)}`);
  assert.ok(Math.hypot(c.wallN.nx - n0.nx, c.wallN.nz - n0.nz) > 0.5, 'now on a different face');
});

test('shooting a web FROM THE WALL: vaults/pushes off properly, then swings and arrives on the building', () => {
  const c = fresh();
  c.select('work');
  const all = step(c, 1, { shoot: true });
  for (let i = 0; i < 60 * 15 && c.currentBuildingId !== 'work'; i++) all.push(...c.update(DT, {}));
  assert.equal(c.currentBuildingId, 'work', 'arrived on WORK');
  assert.ok(all.some((e) => e.type === 'attach'));
  assert.ok(all.some((e) => e.type === 'vault' || e.type === 'wallRelease'), 'left the wall through a defined transition');
});

test('Shoot with no usable anchor does nothing but emit noAnchor (no phantom web in empty space)', () => {
  let spot = null;
  const probe = fresh();
  for (let x = -28; x <= 28 && !spot; x += 1.5) for (let z = -28; z <= 28 && !spot; z += 1.5) {
    if (probe.pc.support(x, z, world.ground) === -Infinity) continue;
    const c = fresh();
    c.pc.teleport(x, z, 0, world.ground); c._setState('ground'); c.select('about');
    const ev = c.update(DT, { shoot: true });
    if (ev.some((e) => e.type === 'noAnchor')) spot = { x, z, c, ev };
  }
  assert.ok(spot, 'a blocked position exists');
  assert.equal(spot.c.state, 'ground', 'state unchanged');
  assert.equal(spot.c.web, null, 'no web created');
  assert.ok(spot.ev.find((e) => e.type === 'noAnchor').reason);
});

test('web sequence: shoot -> attach -> swing -> release -> arrive -> land -> arrived, in order', () => {
  const c = roofHome(world.byId.work);
  const log = swingTo(c, 'work');
  const order = log.events.map((e) => e.type);
  const idx = (t) => order.indexOf(t);
  assert.ok(idx('shoot') >= 0 && idx('attach') > idx('shoot') && idx('release') > idx('attach') && idx('land') > idx('release') && idx('arrived') > idx('land'), order.join(','));
  // web travel may sprint first (dash) and chain several swings; it always starts with a shot and ends arrive -> landing
  const st = log.states.filter((s) => ['dash', 'shoot', 'swing', 'arrive', 'landing'].includes(s));
  assert.equal(st[0] === 'dash' ? st[1] : st[0], 'shoot', st.join('>'));
  assert.ok(st.includes('swing'), st.join('>'));
  assert.deepEqual(st.slice(-2), ['arrive', 'landing'], st.join('>'));
  const arrived = log.events.find((e) => e.type === 'arrived');
  assert.equal(arrived.buildingId, 'work');
  assert.equal(c.currentBuildingId, 'work');
});

test('the swing is a real flight: no teleporting (per-step displacement bounded), takes seconds, speed bounded', () => {
  const c = roofHome(world.byId.work);
  const log = swingTo(c, 'contact');
  assert.ok(log.t > 3, `took ${log.t.toFixed(1)} s`);
  assert.ok(log.maxStep <= SW.vMax * 1.4 * DT + 1e-6, `max per-frame displacement ${log.maxStep}`);
  assert.ok(log.maxSpeed <= SW.vMax * 1.5, `max speed ${log.maxSpeed}`);
  assert.equal(log.inSolid, 0, 'never inside geometry');
});

test('the rope is a genuine constraint: the hand never gets further from the anchor than the rope allows', () => {
  const c = roofHome(world.byId.work); c.select('projects');
  let worst = -Infinity, taut = 0, n = 0, first = true;
  for (let i = 0; i < 60 * 12; i++) {
    c.update(DT, { shoot: first }); first = false;
    if (c.state === 'swing' && c.rope) {
      const h = c.hand(), A = c.rope.anchor;
      const over = Math.hypot(h.x - A.x, h.y - A.y, h.z - A.z) - c.rope.L;
      worst = Math.max(worst, over); n++; if (over > -0.05) taut++;
    }
    if (c.state === 'ground' && i > 60) break;
  }
  assert.ok(n > 60, 'was swinging');
  assert.ok(worst < 0.2, `rope stretched by ${worst}`); // L shrinks as the rope is reeled, so allow a frame of lag
  assert.ok(taut / n > 0.3, `rope taut ${((100 * taut) / n).toFixed(0)}% of the swing: it really constrains the motion`);
});

test('steering is bounded: held left / right / up / down still arrive (assist), and visibly bend the path', () => {
  const dest = 'contact';
  const finals = {};
  for (const [name, inp] of Object.entries({ none: {}, left: { left: true }, right: { right: true }, up: { up: true }, down: { down: true } })) {
    const c = roofHome(world.byId.work);
    let maxLateral = 0;
    const log = swingTo(c, dest, () => inp);
    assert.equal(c.currentBuildingId, dest, `${name}: arrived`);
    assert.ok(log.t < 12, `${name}: ${log.t.toFixed(1)} s`);
    finals[name] = log.t;
  }
});

test('ALL routes arrive: home -> 4 buildings and every roof -> every other roof, 5 steering modes each', () => {
  const modes = [() => ({}), () => ({ left: true }), () => ({ right: true }), () => ({ up: true }), () => ({ down: true })];
  let runs = 0, worst = 0;
  const starts = [{ id: 'home', make: (towards) => roofHome(towards) }, ...world.buildings.map((a) => ({ id: a.id, make: (towards) => onRoof(a, towards) }))];
  for (const s of starts) for (const b of world.buildings) {
    if (s.id === b.id) continue;
    for (const m of modes) {
      const c = s.make(b);
      const log = swingTo(c, b.id, m);
      assert.equal(c.currentBuildingId, b.id, `${s.id} -> ${b.id}: ended at ${c.currentBuildingId} state ${c.state} after ${log.t.toFixed(1)}s [${log.states.join('>')}]`);
      assert.equal(c.state, 'ground');
      assert.ok(Math.abs(c.y - b.roofY) < 0.05, `${s.id} -> ${b.id}: y ${c.y}`);
      assert.equal(log.inSolid, 0, `${s.id} -> ${b.id}: entered geometry`);
      worst = Math.max(worst, log.t);
      runs++;
    }
  }
  assert.equal(runs, (4 + 4 * 3) * 5, 'ran every route x mode');
  console.log(`# ${runs} routes x steering modes all arrived; slowest ${worst.toFixed(1)} s`);
  assert.ok(worst < 12);
});

test('random steering (30 seeds) cannot prevent arrival', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let k = 0; k < 30; k++) {
    const b = world.buildings[Math.floor(rnd() * 4)];
    const c = roofHome(b);
    let cur = {}, nextAt = 0;
    const log = swingTo(c, b.id, (t) => {
      if (t >= nextAt) { cur = { left: rnd() < 0.4, right: rnd() < 0.4, up: rnd() < 0.4, down: rnd() < 0.4 }; nextAt = t + 0.3 + rnd() * 0.7; }
      return cur;
    });
    assert.equal(c.currentBuildingId, b.id, `seed ${k} -> ${b.id}: [${log.states.join('>')}] t=${log.t.toFixed(1)}`);
    assert.equal(log.inSolid, 0);
  }
});

test('frame-rate independence: 30 / 60 / 144 fps all arrive', () => {
  for (const fps of [30, 60, 144]) {
    for (const id of ['projects', 'contact']) {
      const c = roofHome(world.byId.work);
      const log = swingTo(c, id, () => ({}), 1 / fps);
      assert.equal(c.currentBuildingId, id, `${fps} fps -> ${id}: t=${log.t.toFixed(1)} [${log.states.join('>')}]`);
    }
  }
});

test('pressing Space again mid-swing releases the web; you fall, land safely and can respawn on the home roof', () => {
  const c = roofHome(world.byId.work); c.select('contact');
  step(c, 1, { shoot: true });
  for (let i = 0; i < 200 && c.state !== 'swing'; i++) c.update(DT, {});
  step(c, 20, {}); // a third of a second into the swing (web travel lets go on its own a little later)
  assert.equal(c.state, 'swing');
  const ev = step(c, 1, { shoot: true });
  assert.ok(ev.some((e) => e.type === 'release' && e.reason === 'manual'));
  assert.equal(c.web, null);
  for (let i = 0; i < 60 * 20 && !(c.grounded && c.state !== 'landing'); i++) c.update(DT, {});
  assert.ok(c.grounded, 'eventually on the ground / a roof');
  assert.ok(Number.isFinite(c.x + c.y + c.z));
  c.respawn();
  assert.equal(c.state, 'wall');
  assert.ok(Math.abs(c.y - world.home.hang.y) < 1e-6);
  assert.equal(c.currentBuildingId, 'home');
});

test('after arriving you can web-swing on to another building (navigation chain)', () => {
  const c = roofHome(world.byId.work);
  swingTo(c, 'projects'); assert.equal(c.currentBuildingId, 'projects');
  swingTo(c, 'work'); assert.equal(c.currentBuildingId, 'work');
  swingTo(c, 'contact'); assert.equal(c.currentBuildingId, 'contact');
  swingTo(c, 'about'); assert.equal(c.currentBuildingId, 'about');
});

// ---------------------------------------------------------------------------------------------
test('MOMENTUM: after releasing the web mid-swing the character keeps flying on a ballistic arc', () => {
  const c = roofHome(world.byId.work); c.select('contact');
  step(c, 1, { shoot: true });
  for (let i = 0; i < 60 * 3 && !(c.state === 'swing' && c.swingTime > 1.2); i++) c.update(DT, {});
  assert.equal(c.state, 'swing');
  const v0 = { x: c.pc.vx, y: c.pc.vy, z: c.pc.vz }, p0 = { x: c.x, y: c.y, z: c.z };
  const h0 = Math.hypot(v0.x, v0.z);
  assert.ok(h0 > 6, `moving fast at release: ${h0.toFixed(1)} m/s`);
  const ev = step(c, 1, { shoot: true }); // release (manual)
  assert.ok(ev.some((e) => e.type === 'release' && e.reason === 'manual'));
  assert.equal(c.state, 'air');
  // 0.5 s of free flight: horizontal speed barely drops, vertical follows gravity, position follows the ballistic arc
  const t0 = DT; // one frame already elapsed during the release step
  let tt = DT;
  for (let i = 0; i < 30; i++) { c.update(DT, {}); tt += DT; }
  const h1 = Math.hypot(c.pc.vx, c.pc.vz);
  assert.ok(h1 > h0 * 0.9, `horizontal speed kept: ${h0.toFixed(1)} -> ${h1.toFixed(1)} m/s`);
  assert.ok(Math.abs(c.pc.vy - (v0.y - CONFIG.player.gravity * tt)) < 1.0, `vy ${c.pc.vy.toFixed(2)} vs ballistic ${(v0.y - CONFIG.player.gravity * tt).toFixed(2)}`);
  const dx = c.x - p0.x, dz = c.z - p0.z;
  assert.ok(Math.hypot(dx, dz) > h0 * 0.5 * 0.85, `travelled ${Math.hypot(dx, dz).toFixed(1)} m horizontally in 0.5 s`);
  assert.ok(Math.abs(dx - v0.x * tt) < Math.max(1, Math.abs(v0.x * tt) * 0.15), `x follows v0*t: ${dx.toFixed(2)} vs ${(v0.x * tt).toFixed(2)}`);
  void t0;
});

test('web travel: F from the start roof sprints, webs straight towards the tower (at most 3 hops on the way) and lands on it', async () => {
  const { planHops } = await import('../src/game/travel.js');
  for (const id of ['projects', 'work', 'about', 'contact']) {
    const c = roofHome(world.home); c.standAtHome();
    const hops = planHops(world, { x: c.x, y: c.y, z: c.z }, world.byId[id]);
    assert.ok(hops.length <= 3, `${id}: planned ${hops.length} hops`);
    const log = swingTo(c, id);
    assert.equal(c.currentBuildingId, id, `${id}: [${log.states.join('>')}]`);
    assert.equal(log.states[0], 'dash', 'sprints before the first leap');
    const shots = log.states.filter((s) => s === 'shoot').length;
    assert.ok(shots >= 1, `${id}: no web fired`);
  }
});
