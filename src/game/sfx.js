// Original synthesised sound effects (WebAudio). No audio files, no third-party samples: every sound below is
// generated from oscillators and filtered noise, so there is no licensing question and nothing to download.
//
// Every builder has the same signature   build(ctx, out, t, p) -> duration (s)
//   ctx = AudioContext or OfflineAudioContext, out = AudioNode to connect to, t = start time, p = parameters.
// That keeps them pure enough to be rendered offline in a test (tests/audio_render.py measures peak / RMS / silence).
// A little randomness (pitch / level / filter) is applied per call so repeated sounds never sound identical.

const noiseBuffers = new WeakMap();
export function noiseBuffer(ctx) {
  let b = noiseBuffers.get(ctx);
  if (!b) {
    const len = Math.floor(ctx.sampleRate * 2);
    b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 1234567; // deterministic: the offline renders are repeatable
    for (let i = 0; i < len; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = (seed / 2147483648) - 1; }
    noiseBuffers.set(ctx, b);
  }
  return b;
}

const rnd = (a, b) => a + Math.random() * (b - a);
const jit = (v, amt) => v * (1 + (Math.random() * 2 - 1) * amt);

function envGain(ctx, out, t, { attack = 0.004, peak = 0.5, dur = 0.1 }) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0002, t + Math.max(attack + 0.005, dur));
  g.connect(out);
  return g;
}

/** Filtered noise burst. */
function burst(ctx, out, t, { dur = 0.1, type = 'bandpass', f0 = 1000, f1 = f0, q = 1, peak = 0.3, attack = 0.003, offset }) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(Math.max(20, f0), t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = envGain(ctx, out, t, { attack, peak, dur });
  src.connect(f).connect(g);
  src.start(t, offset ?? rnd(0, 1.2), dur + 0.05);
  return dur;
}

/** Pitched tone with an exponential glide. */
function tone(ctx, out, t, { f0 = 440, f1 = f0, dur = 0.1, peak = 0.3, type = 'sine', attack = 0.004 }) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(20, f0), t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = envGain(ctx, out, t, { attack, peak, dur });
  o.connect(g);
  o.start(t); o.stop(t + dur + 0.05);
  return dur;
}

const panned = (ctx, out, pan) => {
  if (!ctx.createStereoPanner) return out;
  const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(out); return p;
};

// ---------------------------------------------------------------------------------------------------------------
// A. Footsteps. surface: 'concrete' (street) | 'rooftop' (gravel / tar roofing) | 'metal' (landing pads, vents)
// ---------------------------------------------------------------------------------------------------------------
function footstep(ctx, out, t, { surface = 'concrete', run = false, foot = 0 } = {}) {
  const o = panned(ctx, out, foot ? 0.1 : -0.1);
  const lvl = (run ? 1.45 : 1) * rnd(0.85, 1.1);
  const pit = (run ? 1.15 : 1) * rnd(0.92, 1.08);
  const dur = run ? 0.09 : 0.13;
  if (surface === 'rooftop') {
    // gritty: low thump + several tiny grains of gravel
    tone(ctx, o, t, { f0: 120 * pit, f1: 60, dur: 0.1, peak: 0.22 * lvl });
    burst(ctx, o, t, { dur: dur + 0.05, type: 'lowpass', f0: 3200 * pit, f1: 900, q: 0.7, peak: 0.2 * lvl });
    for (let i = 0; i < 4; i++) burst(ctx, o, t + rnd(0.005, 0.07), { dur: 0.018, type: 'bandpass', f0: rnd(2500, 6000), q: 3, peak: rnd(0.04, 0.09) * lvl });
  } else if (surface === 'metal') {
    tone(ctx, o, t, { f0: 140 * pit, f1: 75, dur: 0.09, peak: 0.2 * lvl });
    burst(ctx, o, t, { dur: 0.04, type: 'bandpass', f0: 2400 * pit, q: 2, peak: 0.14 * lvl });
    tone(ctx, o, t, { f0: 410 * pit, dur: 0.16, peak: 0.035 * lvl }); // faint ring
    tone(ctx, o, t, { f0: 1130 * pit, dur: 0.1, peak: 0.02 * lvl });
  } else { // concrete: dry heel click + scuff
    tone(ctx, o, t, { f0: 95 * pit, f1: 50, dur: 0.09, peak: 0.28 * lvl });
    burst(ctx, o, t, { dur: 0.035, type: 'bandpass', f0: 1800 * pit, q: 1.2, peak: 0.2 * lvl });
    burst(ctx, o, t + 0.02, { dur: dur, type: 'highpass', f0: 4200, q: 0.5, peak: 0.05 * lvl });
  }
  return 0.25;
}

// ---------------------------------------------------------------------------------------------------------------
// B. Web shooting: mechanical activation -> launch -> attachment
// ---------------------------------------------------------------------------------------------------------------
function webActivate(ctx, out, t) { // the wrist shooter: two sharp mechanical clicks and a tiny servo whine
  tone(ctx, out, t, { f0: 2100, f1: 1500, dur: 0.012, peak: 0.16, type: 'square', attack: 0.001 });
  burst(ctx, out, t, { dur: 0.02, type: 'highpass', f0: 3500, peak: 0.12, attack: 0.001 });
  tone(ctx, out, t + 0.035, { f0: 2900, f1: 2200, dur: 0.01, peak: 0.12, type: 'square', attack: 0.001 });
  burst(ctx, out, t + 0.035, { dur: 0.015, type: 'highpass', f0: 4500, peak: 0.1, attack: 0.001 });
  tone(ctx, out, t + 0.01, { f0: 700, f1: 1500, dur: 0.1, peak: 0.035, type: 'sawtooth' });
  return 0.2;
}
function webLaunch(ctx, out, t) { // thwip
  burst(ctx, out, t, { dur: 0.24, type: 'bandpass', f0: 1200, f1: 7200, q: 3.5, peak: 0.34, attack: 0.006 });
  tone(ctx, out, t, { f0: 850, f1: 2800, dur: 0.12, peak: 0.1, type: 'triangle' });
  return 0.3;
}
function webAttach(ctx, out, t) { // subtle: a soft wet "thup" and a short tightening twang
  tone(ctx, out, t, { f0: 170, f1: 62, dur: 0.16, peak: 0.26, type: 'triangle' });
  burst(ctx, out, t, { dur: 0.06, type: 'highpass', f0: 2600, f1: 900, peak: 0.1 });
  tone(ctx, out, t + 0.02, { f0: 520, f1: 310, dur: 0.16, peak: 0.05, type: 'sine' });
  return 0.25;
}

// ---------------------------------------------------------------------------------------------------------------
// C. Swinging (one-shots; the continuous wind / rope loops live in audio.js)
// ---------------------------------------------------------------------------------------------------------------
function ropeRelease(ctx, out, t) { // the web lets go: a short slack "pfft" and a falling twang
  burst(ctx, out, t, { dur: 0.16, type: 'bandpass', f0: 3200, f1: 600, q: 1.5, peak: 0.16 });
  tone(ctx, out, t, { f0: 330, f1: 170, dur: 0.18, peak: 0.07, type: 'sine' });
  return 0.25;
}
function swingWhoosh(ctx, out, t, { k = 0.5 } = {}) { // acceleration through the air
  burst(ctx, out, t, { dur: 0.5, type: 'bandpass', f0: 250 + 300 * k, f1: 1300 + 1800 * k, q: 0.8, peak: 0.12 + 0.2 * k, attack: 0.12 });
  return 0.6;
}

// ---------------------------------------------------------------------------------------------------------------
// D. Wall sticking and climbing
// ---------------------------------------------------------------------------------------------------------------
function wallAttach(ctx, out, t) { // hand, hand, foot, foot: four small contacts
  const taps = [[0, 0.7], [0.045, 0.6], [0.1, 0.9], [0.15, 0.8]];
  taps.forEach(([dt, k], i) => {
    burst(ctx, out, t + dt, { dur: 0.03, type: 'bandpass', f0: rnd(1900, 2600), q: 3, peak: 0.16 * k });
    tone(ctx, out, t + dt, { f0: rnd(200, 260), f1: 120, dur: 0.05, peak: 0.1 * k });
    if (i % 2) tone(ctx, out, t + dt, { f0: 3400, dur: 0.012, peak: 0.02 });
  });
  burst(ctx, out, t + 0.02, { dur: 0.22, type: 'bandpass', f0: 4200, q: 0.6, peak: 0.03, attack: 0.05 }); // cloth
  return 0.35;
}
function wallGrip(ctx, out, t) { // one hand or foot re-planting while moving: tiny tick + faint fabric scrape
  burst(ctx, out, t, { dur: 0.022, type: 'bandpass', f0: rnd(1800, 2800), q: 3.5, peak: rnd(0.2, 0.3) });
  burst(ctx, out, t + 0.01, { dur: 0.07, type: 'bandpass', f0: rnd(3500, 5200), q: 0.8, peak: 0.07, attack: 0.02 });
  return 0.12;
}
function wallRelease(ctx, out, t) { // peeling away: a quick unstick pop and a soft brush
  tone(ctx, out, t, { f0: 560, f1: 280, dur: 0.05, peak: 0.07 });
  burst(ctx, out, t, { dur: 0.05, type: 'highpass', f0: 3000, peak: 0.1 });
  burst(ctx, out, t + 0.03, { dur: 0.18, type: 'bandpass', f0: 2800, f1: 1400, q: 0.7, peak: 0.05, attack: 0.04 });
  return 0.25;
}
function mantle(ctx, out, t) { // pulling up over the lip
  burst(ctx, out, t, { dur: 0.3, type: 'bandpass', f0: 600, f1: 1800, q: 0.8, peak: 0.07, attack: 0.08 });
  tone(ctx, out, t + 0.3, { f0: 110, f1: 60, dur: 0.12, peak: 0.16 });
  return 0.45;
}

// ---------------------------------------------------------------------------------------------------------------
// E. Landing. impact = fall / arrival speed in m/s
// ---------------------------------------------------------------------------------------------------------------
function land(ctx, out, t, { impact = 8, surface = 'rooftop' } = {}) {
  const k = Math.min(1, Math.max(0.08, impact / 22));
  tone(ctx, out, t, { f0: 130 - 30 * k, f1: 38, dur: 0.14 + 0.3 * k, peak: 0.18 + 0.65 * k });
  burst(ctx, out, t, { dur: 0.08 + 0.16 * k, type: 'lowpass', f0: 1100, f1: 150, q: 0.7, peak: 0.12 + 0.4 * k });
  if (surface === 'rooftop') for (let i = 0; i < 3; i++) burst(ctx, out, t + rnd(0.01, 0.09), { dur: 0.02, type: 'bandpass', f0: rnd(2500, 5500), q: 3, peak: 0.03 + 0.05 * k });
  else burst(ctx, out, t, { dur: 0.04, type: 'bandpass', f0: 2000, q: 1.5, peak: 0.1 + 0.1 * k });
  // small movement after landing: settling cloth + a shoe scuff
  burst(ctx, out, t + 0.14, { dur: 0.2, type: 'bandpass', f0: 3200, f1: 1800, q: 0.7, peak: 0.035 + 0.04 * k, attack: 0.04 });
  burst(ctx, out, t + 0.3, { dur: 0.05, type: 'bandpass', f0: 1700, q: 1.5, peak: 0.04 + 0.03 * k });
  return 0.6;
}
function jump(ctx, out, t) { // push-off + cloth
  tone(ctx, out, t, { f0: 90, f1: 55, dur: 0.08, peak: 0.16 });
  burst(ctx, out, t, { dur: 0.16, type: 'bandpass', f0: 2600, f1: 1500, q: 0.7, peak: 0.05, attack: 0.02 });
  return 0.2;
}

// ---------------------------------------------------------------------------------------------------------------
// G. Interface
// ---------------------------------------------------------------------------------------------------------------
function uiHover(ctx, out, t) { tone(ctx, out, t, { f0: 1500, f1: 1700, dur: 0.045, peak: 0.05, type: 'sine', attack: 0.003 }); return 0.07; }
function uiSelect(ctx, out, t) { // soft two-note tick
  tone(ctx, out, t, { f0: 660, dur: 0.07, peak: 0.1, type: 'triangle' });
  tone(ctx, out, t + 0.06, { f0: 990, dur: 0.09, peak: 0.1, type: 'triangle' });
  return 0.2;
}
function uiConfirm(ctx, out, t) { // entering a building: a distinct rising four-note chord with a shimmer
  [440, 554.4, 659.3, 880].forEach((f, i) => {
    tone(ctx, out, t + i * 0.07, { f0: f, dur: 0.38, peak: 0.1, type: 'triangle' });
    tone(ctx, out, t + i * 0.07, { f0: f * 2.005, dur: 0.3, peak: 0.025, type: 'sine' });
  });
  burst(ctx, out, t, { dur: 0.55, type: 'bandpass', f0: 1500, f1: 6000, q: 1.2, peak: 0.04, attack: 0.15 });
  return 0.8;
}
function uiBack(ctx, out, t) { // returning to the city: a falling sweep and a soft whoosh
  tone(ctx, out, t, { f0: 760, f1: 330, dur: 0.3, peak: 0.1, type: 'triangle' });
  burst(ctx, out, t, { dur: 0.4, type: 'bandpass', f0: 2600, f1: 500, q: 0.8, peak: 0.08, attack: 0.05 });
  return 0.5;
}
function uiDeny(ctx, out, t) { // "can't do that": two low dull blips
  tone(ctx, out, t, { f0: 200, f1: 150, dur: 0.1, peak: 0.12, type: 'sawtooth' });
  tone(ctx, out, t + 0.1, { f0: 170, f1: 120, dur: 0.12, peak: 0.12, type: 'sawtooth' });
  return 0.3;
}

// ---------------------------------------------------------------------------------------------------------------
// H. City opening (the game-style title card and the HUD powering on)
// ---------------------------------------------------------------------------------------------------------------
function titleWhoosh(ctx, out, t) { // the title bars sweep in: an airy rising rush with a low swell under it
  burst(ctx, out, t, { dur: 0.5, type: 'bandpass', f0: 350, f1: 5200, q: 0.9, peak: 0.16, attack: 0.3, offset: 0.2 });
  tone(ctx, out, t + 0.05, { f0: 70, f1: 140, dur: 0.45, peak: 0.08, type: 'sine', attack: 0.3 });
  return 0.55;
}
function titleHit(ctx, out, t) { // the title lands: a deep punch, a bright snap and a short heroic chord
  tone(ctx, out, t, { f0: 150, f1: 42, dur: 0.38, peak: 0.42 });
  burst(ctx, out, t, { dur: 0.16, type: 'lowpass', f0: 2400, f1: 200, q: 0.8, peak: 0.3, attack: 0.002, offset: 0.4 });
  burst(ctx, out, t, { dur: 0.05, type: 'highpass', f0: 4200, peak: 0.12, attack: 0.001, offset: 0.9 });
  [392, 587.3, 784, 1174.7].forEach((f, i) => {
    tone(ctx, out, t + 0.03 + i * 0.035, { f0: f, dur: 0.7, peak: 0.07, type: 'triangle', attack: 0.01 });
    tone(ctx, out, t + 0.03 + i * 0.035, { f0: f * 2.004, dur: 0.5, peak: 0.018, type: 'sine' });
  });
  return 1.0;
}
function hudPower(ctx, out, t) { // the HUD switches on: a quick rising charge that ends in a clean ping
  tone(ctx, out, t, { f0: 140, f1: 900, dur: 0.42, peak: 0.07, type: 'sawtooth', attack: 0.02 });
  burst(ctx, out, t, { dur: 0.42, type: 'bandpass', f0: 600, f1: 4200, q: 2.5, peak: 0.07, attack: 0.25, offset: 1.1 });
  tone(ctx, out, t + 0.42, { f0: 1760, dur: 0.22, peak: 0.07, type: 'sine', attack: 0.002 });
  tone(ctx, out, t + 0.42, { f0: 2640, dur: 0.14, peak: 0.025, type: 'sine', attack: 0.002 });
  return 0.7;
}
function hudBlip(ctx, out, t, { pitch = 1 } = {}) { // each panel snapping open: a tiny digital chirp
  tone(ctx, out, t, { f0: 1500 * pitch, f1: 2300 * pitch, dur: 0.035, peak: 0.05, type: 'square', attack: 0.001 });
  tone(ctx, out, t + 0.03, { f0: 1100 * pitch, dur: 0.06, peak: 0.04, type: 'triangle', attack: 0.002 });
  burst(ctx, out, t, { dur: 0.02, type: 'highpass', f0: 5000, peak: 0.04, attack: 0.001, offset: 0.6 });
  return 0.1;
}

export const SFX = {
  footstep, webActivate, webLaunch, webAttach, ropeRelease, swingWhoosh,
  wallAttach, wallGrip, wallRelease, mantle, land, jump,
  uiHover, uiSelect, uiConfirm, uiBack, uiDeny,
  titleWhoosh, titleHit, hudPower, hudBlip,
};

/** Categories share a cooldown (s): rapid repeats are dropped, so nothing stacks into noise. */
export const COOLDOWN = {
  footstep: 0.11, webActivate: 0.2, webLaunch: 0.2, webAttach: 0.2, ropeRelease: 0.2, swingWhoosh: 0.7,
  wallAttach: 0.3, wallGrip: 0.09, wallRelease: 0.2, mantle: 0.4, land: 0.15, jump: 0.2,
  uiHover: 0.12, uiSelect: 0.1, uiConfirm: 0.4, uiBack: 0.4, uiDeny: 0.3,
  titleWhoosh: 0.5, titleHit: 0.5, hudPower: 0.5, hudBlip: 0.03,
};
