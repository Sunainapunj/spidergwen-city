// Free-aimed DUAL webs for the Character: left and right hand shoot independently, each web has its own anchor and
// is released independently. This file is the orchestration (input edges, projectile flight, states, events); the
// aiming lives in webShooter.js and the rope physics in ropePhysics.js. Installed onto Character.prototype so
// character.js stays readable.
//
// State 'free' = airborne with 0..2 webs (flying or attached). With no web left it falls back to plain 'air'.
import { chooseAnchor, clearLine } from './webShooter.js';
import { stepBody } from './ropePhysics.js';

const SIDES = ['L', 'R'];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function installFreeWebs(Character) {
  Object.assign(Character.prototype, {
    _initWebs() {
      this.webs = { L: null, R: null }; // {phase:'flying'|'attached'|'fading', anchor, tip, L, tension, fade, kind, side}
      this._held = { L: false, R: false };
    },

    /** true while at least one web is flying or attached */
    webActive() {
      return SIDES.some((s) => { const w = this.webs[s]; return w && (w.phase === 'flying' || w.phase === 'attached'); });
    },
    attachedCount() { return SIDES.filter((s) => this.webs[s] && this.webs[s].phase === 'attached').length; },

    _fadeWeb(side, how) {
      const w = this.webs[side];
      if (!w || w.phase === 'fading') return;
      w.phase = 'fading'; w.fade = 0;
      this._emit({ type: 'webRelease', side, how });
    },
    _clearWebs(how) { for (const s of SIDES) this._fadeWeb(s, how); },
    _dropWebsNow() { this.webs = { L: null, R: null }; },

    /** Edge-detect the two web buttons (held flags) and fade finished webs. Runs every frame before the state switch. */
    _webInput(dt, input) {
      const fw = this.cfg.freeWeb;
      for (const s of SIDES) {
        const w = this.webs[s];
        if (w && w.phase === 'fading') { w.fade += dt / fw.fadeTime; if (w.fade >= 1) this.webs[s] = null; }
      }
      const can = this.state === 'ground' || this.state === 'air' || this.state === 'free' || this.state === 'wall';
      for (const s of SIDES) {
        const down = !!(s === 'L' ? input.webL : input.webR);
        const was = this._held[s];
        this._held[s] = down;
        if (down && !was && can && input.aim) this._shootWeb(s, input.aim);
        if (!down && was) {
          const w = this.webs[s];
          if (w && (w.phase === 'flying' || w.phase === 'attached')) this._fadeWeb(s, w.phase === 'flying' ? 'cancel' : 'let go');
        }
      }
    },

    _shootWeb(side, aim) {
      const fw = this.cfg.freeWeb, pc = this.pc;
      const cur = this.webs[side];
      if (cur && cur.phase !== 'fading') return;
      const hand = this.hand();
      const r = chooseAnchor(this.hf, this.world.anchors, hand, aim, fw);
      if (!r.ok) { this._emit({ type: 'webMiss', side, reason: r.reason }); return; }
      const A = r.point;
      const dx = A.x - hand.x, dz = A.z - hand.z, dH = Math.hypot(dx, dz) || 1;
      this.webs[side] = { side, phase: 'flying', anchor: { ...A }, kind: r.kind, anchorId: r.anchorId, t: 0, tipDist: 0, L: 0, tension: 0, fade: 0, tip: { ...hand } };
      if (this.state === 'wall') { // push off the wall
        const n = this.wallN;
        pc.grounded = false;
        pc.vy = fw.launchUp * 0.6;
        pc.vx = n.nx * 2.2 + (dx / dH) * fw.launchForward * 0.5;
        pc.vz = n.nz * 2.2 + (dz / dH) * fw.launchForward * 0.5;
        this.reattach = this.cfg.wall.reattachCooldown;
        this._emit({ type: 'wallRelease', how: 'web' });
      } else if (this.state === 'ground') { // hop off
        pc.grounded = false;
        pc.vy = fw.launchUp;
        pc.vx += (dx / dH) * fw.launchForward;
        pc.vz += (dz / dH) * fw.launchForward;
      }
      this.heading = Math.atan2(dx, dz);
      if (this.state !== 'free') this._setState('free');
      this._emit({ type: 'webShoot', side, kind: r.kind });
    },

    /** Airborne with webs: projectile flight, attach, rope physics, collision, landing. */
    _free(dt, input) {
      const fw = this.cfg.freeWeb, pc = this.pc, hf = this.hf;
      this._dt = dt;
      let hand = this.hand();

      for (const s of SIDES) {
        const w = this.webs[s];
        if (!w) continue;
        if (w.phase === 'flying') {
          w.t += dt;
          const A = w.anchor;
          const dist = Math.hypot(A.x - hand.x, A.y - hand.y, A.z - hand.z) || 1e-6;
          w.tipDist = Math.min(dist, fw.projectileSpeed * w.t);
          const k = w.tipDist / dist;
          w.tip = { x: hand.x + (A.x - hand.x) * k, y: hand.y + (A.y - hand.y) * k, z: hand.z + (A.z - hand.z) * k };
          if (w.tipDist >= dist - 1e-6) {
            w.phase = 'attached';
            w.L = Math.min(dist, fw.maxLength);
            w.tension = 0;
            const b = this.world.buildings.find((q) => w.anchorId === `mast:${q.id}`);
            this._emit({ type: 'webAttach', side: s, point: { ...A }, kind: w.kind, anchorId: w.anchorId, buildingId: b ? b.id : null });
          }
        } else if (w.phase === 'attached' && !clearLine(hf, hand, w.anchor)) {
          this._fadeWeb(s, 'blocked'); // swung behind a building: the web cannot pass through it
        }
      }

      const ropes = SIDES.map((s) => this.webs[s]).filter((w) => w && w.phase === 'attached');
      // steering: world-space direction from the camera-relative stick, else relative to the heading
      let sx = 0, sz = 0;
      if (input.moveDir) { sx = input.moveDir.x; sz = input.moveDir.z; }
      else {
        const side = ((input.turnL || input.strafeL) ? 1 : 0) - ((input.turnR || input.strafeR) ? 1 : 0);
        const fwd = (input.up ? 1 : 0) - (input.down ? 1 : 0);
        sx = Math.cos(this.heading) * side + Math.sin(this.heading) * fwd;
        sz = -Math.sin(this.heading) * side + Math.cos(this.heading) * fwd;
      }
      const ctl = { sx, sz, boost: !!input.run };
      const params = { gravity: fw.gravity, drag: fw.drag, vMax: fw.vMax, handH: this.cfg.player.hand, steerAccel: fw.steerAccel, boostAccel: fw.boostAccel, boostReel: fw.boostReel, minRope: fw.minRope };

      const steps = Math.ceil(dt / (1 / 240)), h = dt / steps;
      this._landed = null;
      let blocked = 0, vyHit = 0;
      for (let i = 0; i < steps && !this._landed; i++) {
        const px0 = pc.x, pz0 = pc.z, py0 = pc.y;
        const vx0 = pc.vx, vz0 = pc.vz;
        vyHit = pc.vy;
        stepBody(pc, ropes, h, params, ctl);
        this._collide(px0, pz0, py0);
        if (!this._landed) blocked = Math.max(blocked, Math.hypot(vx0 - pc.vx, vz0 - pc.vz) > 6 ? 1 : 0);
      }
      this._faceVelocity(dt, 6);
      hand = this.hand();

      if (this._landed) {
        const impact = Math.abs(vyHit);
        this._clearWebs('ground');
        this._landFree(this._landed.y, impact);
        return;
      }
      // swung into a wall hard enough: stick to it (Spider-Man style); the webs let go
      if (blocked && this.reattach <= 0 && this._tryAttach(false)) { this._clearWebs('wall'); return; }
      if (input.wall && this._wallNear()) { this._clearWebs('wall'); if (this._tryAttach(true)) return; }
      if (input.jump && this.attachedCount() > 0) { this._clearWebs('jump'); } // Space = let go of everything, keep momentum
      if (!this.webActive()) { this._setState('air'); }
    },

    _landFree(y, impact) {
      const pc = this.pc, hard = impact > this.cfg.player.hardLandSpeed;
      pc.y = y; pc.grounded = true; pc.vy = 0;
      this.landDur = hard ? 0.5 : 0.28;
      if (hard) { pc.vx *= 0.3; pc.vz *= 0.3; } else { pc.vx *= 0.75; pc.vz *= 0.75; }
      this._setState('landing');
      const roof = this.world.buildings.find((b) => this._onRoofOf(b));
      this._emit({ type: 'land', hard, impact, buildingId: roof ? roof.id : null, free: true });
    },
  });
}
