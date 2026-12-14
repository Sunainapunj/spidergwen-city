import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { PoseDriver, POSES, KEYS } from '../src/game/poseDriver.js';

const C = CONFIG.player, DT = 1 / 60;
const st = (o) => ({ state: 'ground', t: 0, hspeed: 0, vy: 0, grounded: true, back: false, landTime: CONFIG.swing.landTime, standUpTime: CONFIG.swing.standUpTime, aimPitch: 0.6, ...o });
function settle(d, o, secs = 2) { let q; for (let i = 0; i < secs * 60; i++) q = d.step(DT, st({ ...o, t: i * DT })); return q; }

test('sitting: hips on the seat, thighs forward, shins hanging down, legs dangling', () => {
  const d = new PoseDriver(C);
  const q = settle(d, { state: 'sitting' }, 3);
  assert.ok(Math.abs(q.hipY - 0.1) < 0.01);
  assert.ok(Math.abs(q.lThigh + Math.PI / 2) < 0.02 && Math.abs(q.rThigh + Math.PI / 2) < 0.02, 'thighs horizontal, forward');
  assert.ok(Math.abs(q.lKnee - Math.PI / 2) < 0.2 && Math.abs(q.rKnee - Math.PI / 2) < 0.2, 'knees bent 90 deg');
  // shin world angle = thigh + knee ~ 0  => hanging straight down
  assert.ok(Math.abs(q.lThigh + q.lKnee) < 0.2);
  // the legs dangle: the knee angle keeps moving
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < 240; i++) { const p = d.step(DT, st({ state: 'sitting' })); min = Math.min(min, p.lKnee); max = Math.max(max, p.lKnee); }
  assert.ok(max - min > 0.15, `knee sway ${(max - min).toFixed(2)} rad`);
});

test('standing idle: upright, arms down, slight breathing only', () => {
  const q = settle(new PoseDriver(C), { state: 'ground', hspeed: 0 });
  assert.ok(Math.abs(q.hipY - 0.9) < 0.01 && Math.abs(q.lThigh) < 0.01 && Math.abs(q.spineX) < 0.03);
});

test('walking: stride rate matches ground speed (no foot sliding) at walk and run speed', () => {
  for (const [speed, legLen] of [[C.walkSpeed, 1.07], [C.runSpeed, 1.07], [C.walkSpeed, 0.84]]) {
    const d = new PoseDriver(C, { legLength: legLen });
    settle(d, { state: 'ground', hspeed: speed }, 1); // let the pose settle
    const p0 = d.phase;
    for (let i = 0; i < 60; i++) d.step(DT, st({ state: 'ground', hspeed: speed }));
    const rate = d.phase - p0; // rad / s
    const run = Math.min(1, Math.max(0, (speed - C.walkSpeed) / (C.runSpeed - C.walkSpeed)));
    const A = 0.5 + (0.95 - 0.5) * run;
    // stance-foot speed = (thigh angular speed at the zero crossing) * leg length = A * rate * legLen = ground speed
    assert.ok(Math.abs(A * rate * legLen - speed) < 0.02 * speed, `speed ${speed}, leg ${legLen}: foot speed ${(A * rate * legLen).toFixed(2)}`);
  }
});

test('walking backwards runs the cycle in reverse', () => {
  const d = new PoseDriver(C);
  settle(d, { state: 'ground', hspeed: 2 }, 1);
  const p0 = d.phase;
  for (let i = 0; i < 30; i++) d.step(DT, st({ state: 'ground', hspeed: 2, back: true }));
  assert.ok(d.phase < p0 - 0.5);
});

test('legs alternate while walking: left and right thighs are in antiphase', () => {
  const d = new PoseDriver(C);
  settle(d, { state: 'ground', hspeed: C.walkSpeed }, 1);
  for (let i = 0; i < 120; i++) { const q = d.step(DT, st({ state: 'ground', hspeed: C.walkSpeed })); assert.ok(Math.abs(q.lThigh + q.rThigh) < 1e-9); }
});

test('web-shoot: right arm points at the target (raised by the aim pitch), left arm trails', () => {
  const q = settle(new PoseDriver(C), { state: 'shoot', aimPitch: 0.8 }, 1);
  assert.ok(Math.abs(q.rArmX - (-Math.PI / 2 - 0.8)) < 0.02);
  assert.ok(q.lArmX > 0.4);
});

test('swinging: one arm up holding the web, body leans back, legs trail, whole-body lean follows climb/fall', () => {
  const q = settle(new PoseDriver(C), { state: 'swing', aimPitch: 0.7, vy: -6 }, 1);
  assert.ok(q.rArmX < -Math.PI / 2, 'right arm overhead');
  assert.ok(q.spineX < -0.2, 'leaning back');
  assert.ok(q.rThigh > 0.3, 'trailing leg');
  assert.ok(q.lean > 0, 'falling => leans one way');
  const rising = settle(new PoseDriver(C), { state: 'swing', vy: 6 }, 1);
  assert.ok(rising.lean < 0, 'rising => the other way');
});

test('jump vs fall use different poses; landing crouches deep then recovers by landTime', () => {
  const up = settle(new PoseDriver(C), { state: 'air', vy: 5 }, 1), fall = settle(new PoseDriver(C), { state: 'air', vy: -8 }, 1);
  assert.ok(up.lThigh < fall.lThigh - 0.3);
  const d = new PoseDriver(C);
  settle(d, { state: 'arrive' }, 1);
  let minHip = Infinity, q;
  const LT = CONFIG.swing.landTime;
  for (let i = 0; i < Math.round(LT * 60); i++) { q = d.step(DT, st({ state: 'landing', t: i * DT })); minHip = Math.min(minHip, q.hipY); }
  assert.ok(minHip < 0.65, `crouched to ${minHip.toFixed(2)}`);
  for (let i = 0; i < 60; i++) q = d.step(DT, st({ state: 'ground', hspeed: 0, t: i * DT }));
  assert.ok(Math.abs(q.hipY - 0.9) < 0.03, 'back on its feet');
});

test('the full intro-to-swing sequence never pops: no parameter jumps by more than 0.35 rad (20 deg) in one 60 fps frame', () => {
  const d = new PoseDriver(C);
  const seq = [['sitting', 2], ['standup', CONFIG.swing.standUpTime], ['ground', 1.5], ['shoot', 0.3], ['swing', 3], ['arrive', 1.2], ['landing', CONFIG.swing.landTime], ['ground', 1]];
  let prev = null, worst = 0, where = '';
  for (const [state, secs] of seq) {
    for (let i = 0; i < Math.round(secs * 60); i++) {
      const q = d.step(DT, st({ state, t: i * DT, hspeed: state === 'ground' && secs === 1.5 ? 3 : 0, vy: state === 'swing' ? 2 : 0 }));
      if (prev) for (const k of KEYS) { const dd = Math.abs(q[k] - prev[k]); if (dd > worst) { worst = dd; where = `${state}/${k}`; } }
      prev = q;
    }
  }
  assert.ok(worst < 0.35, `largest single-frame change ${worst.toFixed(3)} rad at ${where}`);
});

test('POSES table is complete', () => {
  for (const p of Object.values(POSES)) for (const k of KEYS) assert.ok(Number.isFinite(p[k]), k);
});
