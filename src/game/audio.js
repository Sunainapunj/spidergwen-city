// Audio engine: MUTED BY DEFAULT. No AudioContext is created (so nothing can autoplay) until the visitor
// clicks the sound toggle, which is a user gesture and therefore satisfies browser autoplay policy.
// Every public method is a silent no-op while muted, so game code can call it unconditionally.
//
//   music       -> the background theme (public/audio/theme.m4a, 1:19-2:20 of the track), looped with a crossfade
//   one-shots   -> ONLY three sounds: jump, web shot, web attach (sfx.js builders, cooldown + voice cap).
//                  Every other cue (footsteps, wall, landing, interface, ambience) is intentionally silent: the
//                  methods still exist so game code can call them, they just do nothing.
//   master      -> volume (0..1) -> compressor/limiter -> destination
import { SFX, COOLDOWN } from './sfx.js';
import { CONFIG } from '../config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ALLOWED = new Set(['jump', 'webActivate', 'webLaunch', 'webAttach']); // the only gameplay sound effects that play
const CUES = new Set(['titleWhoosh', 'titleHit', 'hudPower', 'hudBlip']); // the city's opening sequence

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.muted = true;
    this.volume = CONFIG.audio.defaultVolume;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.music = null;
    this.nextMusicAt = 0;
    this.lastPlayed = new Map();
    this.voices = []; // end times of live one-shots
  }

  get enabled() { return !this.muted && !!this.ctx && this.ctx.state !== 'closed'; }

  /** Must be called from a user gesture (a click) to unmute the first time. */
  setMuted(muted) {
    this.muted = muted;
    if (!muted) {
      if (!this.ctx) this._init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      this._applyVolume(0.15);
    } else if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      // stop the clock: a suspended context uses no CPU and cannot make a sound
      setTimeout(() => { if (this.muted && this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }, 400);
    }
    return this.muted;
  }

  /**
   * Music ON by default. Browsers keep audio suspended until the first user gesture, so the context is created now and
   * resumed on the first click / key / touch anywhere on the page (or immediately, where the browser allows autoplay).
   */
  autoStart() {
    if (typeof window === 'undefined') return;
    this.setMuted(false);
    const events = ['pointerdown', 'keydown', 'touchstart'];
    const unlock = () => {
      if (!this.ctx || this.muted) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      if (this.ctx.state === 'running') for (const e of events) window.removeEventListener(e, unlock, true);
    };
    for (const e of events) window.addEventListener(e, unlock, true);
    this._unlock = unlock;
  }

  setVolume(v) {
    this.volume = clamp(v, 0, 1);
    if (!this.muted) this._applyVolume(0.05);
    return this.volume;
  }

  _applyVolume(tc) {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume * this.volume, this.ctx.currentTime, tc); // squared: perceptual taper
  }

  // ---- graph ---------------------------------------------------------------------------------
  _init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    const comp = ctx.createDynamicsCompressor(); // safety limiter: overlapping sounds can never clip
    comp.threshold.value = -10; comp.knee.value = 12; comp.ratio.value = 8; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master = ctx.createGain(); this.master.gain.value = 0;
    this.master.connect(comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain(); this.sfxBus.gain.value = 0.9; this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = CONFIG.audio.musicLevel; this.musicBus.connect(this.master);
    this._loadMusic();
  }

  // ---- background music: the trimmed clip, looped with an overlapping fade so the seam is smooth --------
  async _loadMusic() {
    try {
      const res = await fetch(CONFIG.audio.musicUrl);
      if (!res.ok) throw new Error(res.status);
      const buf = await res.arrayBuffer();
      this.music = await new Promise((ok, no) => this.ctx.decodeAudioData(buf, ok, no));
      this.nextMusicAt = this.ctx.currentTime + 0.1;
      this._scheduleMusic();
    } catch (e) { console.warn('Background music unavailable:', e); }
  }

  _scheduleMusic() {
    if (!this.music || !this.ctx) return;
    const ctx = this.ctx, fade = CONFIG.audio.musicFade, t = this.nextMusicAt, d = this.music.duration;
    const src = ctx.createBufferSource(); src.buffer = this.music;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + fade);
    g.gain.setValueAtTime(1, t + d - fade); g.gain.linearRampToValueAtTime(0.0001, t + d);
    src.connect(g).connect(this.musicBus);
    src.start(t); src.stop(t + d + 0.05);
    this.nextMusicAt = t + d - fade; // the next pass fades in while this one fades out
  }

  // ---- one-shots -----------------------------------------------------------------------------
  _play(name, params = {}, { priority = 1, delay = 0 } = {}) {
    if (!this.enabled || !ALLOWED.has(name)) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const cd = COOLDOWN[name] ?? 0.1;
    if (now - (this.lastPlayed.get(name) ?? -9) < cd) return; // throttle
    this.voices = this.voices.filter((e) => e > now);
    if (this.voices.length >= CONFIG.audio.maxVoices && priority < 2) return; // voice cap (important sounds still pass)
    this.lastPlayed.set(name, now);
    const dur = SFX[name](ctx, this.sfxBus, now + delay + 0.005, params);
    this.voices.push(now + delay + dur);
  }

  /** The city's opening sequence: plays a cue at an exact offset (s) from now, so a run of them stays in time. */
  cue(name, delay = 0, params = {}) {
    if (!this.enabled || !CUES.has(name) || this.ctx.state !== 'running') return;
    SFX[name](this.ctx, this.sfxBus, this.ctx.currentTime + delay + 0.005, params);
  }

  // the three sounds that play
  jump() { this._play('jump', {}, { priority: 2 }); }
  shoot() { this._play('webActivate', {}, { priority: 2 }); this._play('webLaunch', {}, { priority: 2, delay: 0.06 }); }
  attach() { this._play('webAttach', {}, { priority: 2 }); }

  // intentionally silent (kept so game code can call them unconditionally)
  footstep() {}
  release() {}
  deny() {}
  wallAttach() {}
  wallGrip() {}
  wallRelease() {}
  mantle() {}
  land() {}
  hover() {}
  select() {}
  confirm() {}
  back() {}

  /**
   * Call every frame: keeps the music looping and dips it while a portfolio panel is open.
   * @param {number} dt
   * @param {{paused:boolean}} s
   */
  update(dt, s) {
    if (!this.enabled || !this.musicBus) return;
    const t = this.ctx.currentTime;
    if (this.music && t > this.nextMusicAt - 1) this._scheduleMusic();
    this.musicBus.gain.setTargetAtTime(CONFIG.audio.musicLevel * (s.paused ? 0.6 : 1), t, 0.5);
  }

  dispose() {
    if (this.ctx) this.ctx.close();
    this.ctx = null;
  }
}
