// Character state machine + web-swing physics. Pure (no three.js, no DOM): unit-tested in Node.
//
// States:  wall (clinging / climbing)  <->  ground <-> air
//          wall --climb over the lip--> mantle -> ground
//          (wall|ground|air) --web--> shoot -> swing -> arrive -> landing -> ground
//
// Swing model (documented honestly): a real inextensible-rope pendulum (gravity, momentum, drag, rope
// length constraint, radial-velocity removal) PLUS a bounded guidance acceleration and a slow reel-in.
// A pure pendulum cannot gain height, and every portfolio roof is higher than the one you leave from,
// so without the assist you would never arrive. The assist is capped, so steering still bends the path.
import { PlayerController } from './controller.js';
import { findAnchor, landingPoint, lineClear } from './buildings.js';
import { planHops } from './travel.js';
import { installFreeWebs } from './characterWebs.js';
import { castWall, findWallAhead, headingIntoWall, stepAlongWall, solidAt, wrapAngle } from './wall.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const smooth = (t) => t * t * (3 - 2 * t);

export class Character {
  /**
   * @param {import('./heightfield.js').Heightfield} hf
   * @param {object} CONFIG
   * @param {ReturnType<import('./buildings.js').buildWorld>} world
   */
  constructor(hf, CONFIG, world) {
    this.hf = hf;
    this.cfg = CONFIG;
    this.world = world;
    this.pc = new PlayerController(hf, CONFIG.player, { ledgeGuard: false });
    this.state = 'wall';
    this.t = 0; // seconds in the current state
    this.heading = world.home.hang.heading; // direction (sin h, cos h): where the character (and camera) look
    this.selectedId = CONFIG.firstDestination;
    this.web = null; // {phase:'flying'|'attached', anchor, kind, t}
    this.rope = null; // {anchor, L}
    this.target = null; // landing point of the current swing
    this.targetBuilding = null;
    this.currentBuildingId = null; // building whose roof we are standing on
    this.swingTime = 0;
    this.hspeed = 0;
    this.wallN = null; // {nx,nz}: outward normal of the wall we cling to
    this.wallVel = { climb: 0, lat: 0 }; // for animation / audio
    this.autoShoot = false; // "shoot web" was pressed on a wall with no clear line: climb over the lip, then shoot
    this.reattach = 0; // cooldown after letting go
    this.landDur = CONFIG.swing.landTime;
    this.mantle = null;
    this.travel = null; // web travel in progress: {goalId, hops:[{id, anchor}], cur, dir, chain}
    this._events = [];
    this._initWebs();
    this.hangAtHome();
  }

  // ---- convenience -----------------------------------------------------------------
  get x() { return this.pc.x; }
  get y() { return this.pc.y; }
  get z() { return this.pc.z; }
  get speed() { return Math.hypot(this.pc.vx, this.pc.vy, this.pc.vz); }
  get grounded() { return this.pc.grounded; }
  hand() { return { x: this.pc.x, y: this.pc.y + this.cfg.player.hand, z: this.pc.z }; }
  get chestY() { return this.pc.y + 1.0; }

  /** Start / respawn: clinging to the outer wall of the starting building, just under the roof lip. */
  hangAtHome() {
    const h = this.world.home.hang, pc = this.pc;
    pc.x = h.x; pc.y = h.y; pc.z = h.z;
    pc.vx = pc.vy = pc.vz = 0;
    pc.grounded = false;
    this.web = null; this.rope = null; this.target = null; this.targetBuilding = null;
    this._dropWebsNow();
    this.autoShoot = false; this.mantle = null; this.travel = null;
    this.currentBuildingId = 'home';
    this.wallN = { nx: h.nx, nz: h.nz };
    this.heading = pc.facing = h.heading;
    this._setState('wall');
  }

  /** Start / respawn standing on the start roof (the cinematic's starting spot), facing the launch pole / the city. */
  standAtHome() {
    const w = this.world.home, st = w.stand || { x: w.center.x, y: w.roofY, z: w.center.z }, pc = this.pc;
    pc.teleport(st.x, st.z, 0, st.y);
    pc.vx = pc.vy = pc.vz = 0;
    this.web = null; this.rope = null; this.target = null; this.targetBuilding = null;
    this._dropWebsNow();
    this.autoShoot = false; this.mantle = null; this.travel = null;
    this.currentBuildingId = 'home';
    this.heading = pc.facing = w.standHeading ?? Math.PI;
    this._setState('ground');
  }

  select(id) {
    if (this.world.byId[id]) this.selectedId = id;
  }

  _setState(s) { this.state = s; this.t = 0; }
  _emit(e) { this._events.push(e); }

  /**
   * @param {number} dt
   * @param {{up?:boolean,down?:boolean,turnL?:boolean,turnR?:boolean,strafeL?:boolean,strafeR?:boolean,run?:boolean,
   *          shoot?:boolean,jump?:boolean,wall?:boolean}} input
   *   shoot / jump / wall are edge-triggered (true only on the frame the key went down)
   * @returns {Array<{type:string}>} events produced this step
   */
  update(dt, input) {
    dt = clamp(dt, 0, 0.05);
    this._events = [];
    if (dt === 0) return this._events;
    this.t += dt;
    this.reattach = Math.max(0, this.reattach - dt);
    this.wallVel.climb = 0; this.wallVel.lat = 0;
    this._webInput(dt, input);

    switch (this.state) {
      case 'wall': this._wall(dt, input); break;
      case 'mantle': this._mantle(dt); break;
      case 'ground': this._ground(dt, input); break;
      case 'dash': this._dash(dt, input); break;
      case 'air': this._air(dt, input); break;
      case 'free': this._free(dt, input); break;
      case 'shoot': this._shoot(dt, input); break;
      case 'swing': this._swing(dt, input); break;
      case 'arrive': this._arrive(dt); break;
      case 'landing':
        if (this.t >= this.landDur) {
          this._setState('ground');
          const b = this.targetBuilding;
          if (b && this._onRoofOf(b)) {
            this.currentBuildingId = b.id;
            this.travel = null;
            this._emit({ type: 'arrived', buildingId: b.id });
          } else if (this.travel) { this._setState('dash'); break; } // touched down on the way: sprint on, leap, web again
          this.targetBuilding = null;
        }
        break;
      default: break;
    }
    this._trackRoof();
    if (this.state !== 'wall') this.pc.facing = this.heading;
    this.hspeed = Math.hypot(this.pc.vx, this.pc.vz);
    // safety net: a body that ends up below the street with no support (squeezed into a too-narrow gap) is moved to the nearest free spot
    if (this.pc.y < this.world.ground - 0.3 && this.state !== 'wall' && this.state !== 'mantle') this._unstick();
    // safety net: never fall through the world
    if (this.pc.y < this.world.ground - 25) { this.respawn(); this._emit({ type: 'respawn', reason: 'fell' }); }
    return this._events;
  }

  /** Which roof (portfolio building or home) are we standing on? Emits roofEnter / roofLeave on change (drives the "press Enter" prompt). */
  _trackRoof() {
    if (!this.pc.grounded || (this.state !== 'ground' && this.state !== 'landing')) return;
    const roof = this.world.buildings.concat([this.world.home]).find((b) => this._onRoofOf(b)) || null;
    const id = roof ? roof.id : null;
    if (id !== this.currentBuildingId) {
      this.currentBuildingId = id;
      this._emit({ type: id ? 'roofEnter' : 'roofLeave', buildingId: id });
    }
  }

  // ---- movement shared by ground / air ----------------------------------------------------
  _moveDir(input, steerScale = 1) {
    const c = this.cfg.player;
    if (input.moveDir) { // camera-relative stick / WASD: walk in that world direction and face it (no tank turning)
      const mx = input.moveDir.x, mz = input.moveDir.z, l = Math.hypot(mx, mz);
      if (l < 0.08) return { dirX: 0, dirZ: 0, f: 0, s: 0 };
      const target = Math.atan2(mx, mz);
      this.heading = wrap(this.heading + wrap(target - this.heading) * (1 - Math.exp(-12 * this._dt)));
      const k = Math.min(1, l);
      return { dirX: (mx / l) * k, dirZ: (mz / l) * k, f: k, s: 0 };
    }
    const turn = (input.turnL ? 1 : 0) - (input.turnR ? 1 : 0); // left turns left (heading increases)
    this.heading = wrap(this.heading + turn * c.steerRate * steerScale * this._dt);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const lx = Math.cos(this.heading), lz = -Math.sin(this.heading);
    const f = (input.up ? 1 : 0) - (input.down ? c.backSpeedFactor : 0);
    const s = (input.strafeL ? 1 : 0) - (input.strafeR ? 1 : 0);
    return { dirX: fx * f + lx * s, dirZ: fz * f + lz * s, f, s };
  }

  _ground(dt, input) {
    const pc = this.pc;
    this._dt = dt;
    const m = this._moveDir(input);
    const moving = m.f !== 0 || m.s !== 0;
    const wasGrounded = pc.grounded;
    pc.update(dt, { dirX: m.dirX, dirZ: m.dirZ, run: !!input.run && moving && m.f >= 0, jump: !!input.jump });
    if (input.shoot) { this._tryShoot(); return; }
    if (input.wall) { this._tryAttach(true); return; }
    if (this.travel) { this._setState('dash'); return; } // a web chain that touched down on the way keeps going
    if (wasGrounded && !pc.grounded) {
      this._setState('air');
      if (input.jump) this._emit({ type: 'jump' });
    }
  }

  _air(dt, input) {
    const pc = this.pc;
    this._dt = dt;
    const m = this._moveDir(input, 0.6);
    const vyBefore = pc.vy;
    pc.update(dt, { dirX: m.dirX, dirZ: m.dirZ, run: !!input.run });
    if (input.shoot) { this.travel = null; this._tryShoot(); return; }
    if (this.travel && this.travel.chain > 0) { // web travel: a beat of free flight after letting go, then the next web
      this.travel.chain -= dt;
      if (this.travel.chain <= 0 && !this._tryShoot()) this.travel = null;
      if (this.state !== 'air') return;
    }
    if (input.wall || (input.up && this.reattach <= 0)) { // E, or running into a wall: stick to it
      if (this._tryAttach(!!input.wall)) return;
    }
    if (pc.grounded) {
      const impact = Math.abs(vyBefore);
      if (impact > this.cfg.player.hardLandSpeed) { this.landDur = 0.5; this._land(pc.y, impact, false); }
      else { this._setState('ground'); this._emit({ type: 'land', hard: false, impact }); }
    }
  }

  // ---- wall ---------------------------------------------------------------------------------
  /**
   * Grab the wall in front of the character (E, or running into it in the air).
   * @param {boolean} announce emit a "no wall" event when nothing is in reach (key press only)
   */
  _tryAttach(announce) {
    const w = this.cfg.wall, pc = this.pc;
    if (this.reattach > 0) return false;
    const reach = pc.grounded ? w.reach : w.airReach;
    // press E: fan wide; auto-stick while running into it: only straight ahead
    const hit = findWallAhead(this.hf, pc.x, this.chestY, pc.z, this.heading, announce ? reach + 0.6 : reach * 0.75, announce ? 70 : 25);
    if (!hit) { if (announce) this._emit({ type: 'noWall' }); return false; }
    this.autoShoot = false;
    this.wallN = { nx: hit.nx, nz: hit.nz };
    pc.x = hit.hx + hit.nx * w.offset; pc.z = hit.hz + hit.nz * w.offset;
    pc.vx = pc.vy = pc.vz = 0; pc.grounded = false;
    this.heading = headingIntoWall(hit.nx, hit.nz);
    this.currentBuildingId = null;
    this._setState('wall');
    this._emit({ type: 'wallAttach', nx: hit.nx, nz: hit.nz });
    return true;
  }

  _detach(kind) {
    const w = this.cfg.wall, pc = this.pc, n = this.wallN;
    this.reattach = w.reattachCooldown;
    this.autoShoot = false;
    if (kind === 'jump') { pc.vx = n.nx * w.jumpOff; pc.vz = n.nz * w.jumpOff; pc.vy = w.jumpUp; }
    else { pc.vx = n.nx * 1.2; pc.vz = n.nz * 1.2; pc.vy = 0; }
    pc.grounded = false;
    this._setState('air');
    this._emit({ type: 'wallRelease', how: kind });
  }

  _wall(dt, input) {
    const w = this.cfg.wall, pc = this.pc, hf = this.hf;
    const n = this.wallN;
    pc.vx = pc.vy = pc.vz = 0;
    this.heading = headingIntoWall(n.nx, n.nz);

    if (input.shoot) { this._tryShoot(); if (this.state !== 'wall' || this.autoShoot) return; }
    if (input.jump) { this._detach('jump'); return; }
    if (input.wall) { this._detach('drop'); return; }

    const up = this.autoShoot ? true : input.up;
    const climbIn = (up ? 1 : 0) - (input.down ? 1 : 0);
    const latIn = ((input.strafeL ? 1 : 0) - (input.strafeR ? 1 : 0)) + ((input.turnL ? 1 : 0) - (input.turnR ? 1 : 0));
    const run = !!input.run || this.autoShoot;
    const cs = (run ? w.climbRun : w.climbSpeed) * climbIn;
    const ls = (run ? w.strafeRun : w.strafeSpeed) * clamp(latIn, -1, 1);

    // lateral first (corners), then vertical
    if (ls !== 0) {
      const r = stepAlongWall(hf, { x: pc.x, z: pc.z, nx: n.nx, nz: n.nz }, ls * dt, pc.y, w.offset);
      if (r) {
        const turned = r.nx !== n.nx || r.nz !== n.nz;
        pc.x = r.x; pc.z = r.z;
        if (turned) {
          this.wallN = { nx: r.nx, nz: r.nz };
          if (this.t - (this._cornerT ?? -9) > 0.6) { this._cornerT = this.t; this._emit({ type: 'wallCorner', kind: r.corner }); } // once per corner, not per frame
        }
        this.wallVel.lat = ls;
      }
    }
    const nn = this.wallN;
    if (cs !== 0) {
      const y1 = pc.y + cs * dt;
      // the wall must still be there at the new altitude; otherwise we have reached its top (or the street)
      const sx = pc.x - nn.nx * w.offset, sz = pc.z - nn.nz * w.offset; // surface point under the hands
      const top = hf.heightAt(sx - nn.nx * 0.12, sz - nn.nz * 0.12);
      const street = this._streetBelow(pc.x, pc.z);
      if (cs > 0 && y1 + w.topOutMargin >= top) { this._startMantle(top); return; }
      if (cs < 0 && y1 <= street + 0.02) {
        pc.y = street;
        pc.x += nn.nx * 0.45; pc.z += nn.nz * 0.45; // step off the wall
        pc.vx = pc.vy = pc.vz = 0; pc.grounded = true;
        this.autoShoot = false;
        this.reattach = 0.25;
        this._setState('ground');
        this._emit({ type: 'wallRelease', how: 'ground' });
        return;
      }
      pc.y = y1;
      this.wallVel.climb = cs;
    }

    // never be inside geometry (corner clamp rounding etc.)
    for (let i = 0; i < 8 && solidAt(hf, pc.x, this.chestY, pc.z); i++) { pc.x += nn.nx * 0.05; pc.z += nn.nz * 0.05; }
    this.heading = headingIntoWall(nn.nx, nn.nz);
  }

  /** Ground height at the foot of the wall (the street, or a lower roof). */
  _streetBelow(x, z) {
    const n = this.wallN, hf = this.hf;
    let best = this.world.ground;
    for (const d of [0.9, 1.4, 2.0]) { // sample a little way out from the wall; take the highest open surface below us
      const h = hf.heightAt(x + n.nx * d, z + n.nz * d);
      if (h > -Infinity && h < this.pc.y + 0.2) best = Math.max(best, h);
    }
    return best;
  }

  _startMantle(top) {
    const w = this.cfg.wall, pc = this.pc, n = this.wallN;
    this.mantle = {
      from: { x: pc.x, y: pc.y, z: pc.z },
      to: { x: pc.x - n.nx * (w.offset + 0.65), y: top, z: pc.z - n.nz * (w.offset + 0.65) },
    };
    this._setState('mantle');
    this._emit({ type: 'mantle' });
  }

  _mantle(dt) {
    const w = this.cfg.wall, pc = this.pc, m = this.mantle;
    const u = clamp(this.t / w.mantleTime, 0, 1);
    const up = smooth(clamp(u / 0.6, 0, 1)), over = smooth(clamp((u - 0.35) / 0.65, 0, 1));
    pc.y = m.from.y + (m.to.y - m.from.y) * up;
    pc.x = m.from.x + (m.to.x - m.from.x) * over;
    pc.z = m.from.z + (m.to.z - m.from.z) * over;
    pc.vx = pc.vy = pc.vz = 0;
    if (u >= 1) {
      pc.x = m.to.x; pc.y = m.to.y; pc.z = m.to.z; pc.grounded = true;
      this.mantle = null;
      this.reattach = 0.3;
      this._setState('ground');
      this._emit({ type: 'wallRelease', how: 'top' });
      const roofOf = this.world.buildings.concat([this.world.home]).find((b) => Math.abs(b.roofY - pc.y) < 0.4 && pc.x > b.bounds.minX && pc.x < b.bounds.maxX && pc.z > b.bounds.minZ && pc.z < b.bounds.maxZ);
      this.currentBuildingId = roofOf ? roofOf.id : null;
      if (this.autoShoot) { this.autoShoot = false; this._tryShoot(); }
    }
  }

  // ---- web -----------------------------------------------------------------------------
  _tryShoot() {
    const b = this.world.byId[this.selectedId];
    if (!b) return false;
    const pc = this.pc, sw = this.cfg.swing;
    // web travel: plan a chain of 2-3 swings through anchors on the way instead of one web straight to the tower
    if (!this.travel && (this.state === 'ground' || this.state === 'wall' || this.state === 'air')) {
      const hops = planHops(this.world, { x: pc.x, y: pc.y, z: pc.z }, b);
      if (hops.length) {
        this.travel = { goalId: b.id, hops, cur: null, dir: null, chain: 0 };
        this._emit({ type: 'travel', buildingId: b.id, hops: hops.length });
        if (this.state === 'ground') { this._setState('dash'); return true; } // sprint a few steps first, then leap
      }
    }
    if (this.travel && this.travel.hops.length && this._shootHop(b)) return true;
    const fromWall = this.state === 'wall';
    let a = findAnchor(this.hf, { x: pc.x, y: pc.y, z: pc.z }, b, this.cfg);
    if (!a.ok && this.travel) { // end of a web chain: zip to the tower's mast even if it is only level with her
      const hand = this.hand(), M = { x: b.mast.x, y: b.mast.topY, z: b.mast.z };
      if (M.y > hand.y - 1.5 && Math.hypot(M.x - hand.x, M.y - hand.y, M.z - hand.z) < sw.maxAnchorDist && lineClear(this.hf, hand, M)) a = { ok: true, point: M, kind: 'mast' };
    }
    if (!a.ok && this.travel) {
      // end of a web chain with no anchor left above her: dive onto the roof (the arrive glide) if it is close enough
      const tgt = landingPoint(b, { x: pc.x, z: pc.z }, 1.3);
      if (Math.hypot(tgt.x - pc.x, tgt.z - pc.z) < 12 && pc.y > b.roofY - 0.5) {
        this.targetBuilding = b; this.target = tgt; this.travel = null;
        pc.grounded = false; this.fastArrive = true; // a quick dive, not a slow float
        this._setState('arrive');
        return true;
      }
      // in the air: keep falling and fire again as soon as the tower's mast is above her (see _air)
      if (this.state === 'air') { this.travel.chain = 0.12; return true; }
      this.travel = null;
    }
    if (!a.ok) {
      if (fromWall && !this.autoShoot && a.reason === 'blocked by a building') {
        // the building we cling to is in the way: scramble over its lip first, then shoot (see _mantle)
        const n = this.wallN;
        const top = this.hf.heightAt(pc.x - n.nx * (this.cfg.wall.offset + 0.12), pc.z - n.nz * (this.cfg.wall.offset + 0.12));
        if (top - pc.y <= this.cfg.wall.maxAutoClimb) {
          this.autoShoot = true;
          this._emit({ type: 'vault', buildingId: b.id });
          return true;
        }
      }
      this._emit({ type: 'noAnchor', reason: a.reason, buildingId: b.id });
      return false;
    }

    const hand = this.hand();
    const dx = a.point.x - hand.x, dz = a.point.z - hand.z;
    const dH = Math.hypot(dx, dz) || 1;
    this.heading = Math.atan2(dx, dz);
    this.web = { phase: 'flying', anchor: a.point, kind: a.kind, t: 0 };
    this.targetBuilding = b;
    this.target = landingPoint(b, { x: pc.x, z: pc.z }, 1.3);
    this.autoShoot = false;
    if (this.state === 'wall') { // push off the wall
      const n = this.wallN;
      pc.grounded = false;
      pc.vy = sw.launchUp * 0.6;
      pc.vx = n.nx * 2.2 + (dx / dH) * sw.launchForward * 0.5;
      pc.vz = n.nz * 2.2 + (dz / dH) * sw.launchForward * 0.5;
      this.reattach = this.cfg.wall.reattachCooldown;
      this._emit({ type: 'wallRelease', how: 'web' });
    } else if (this.state === 'ground' || this.state === 'dash') { // hop off
      pc.grounded = false;
      pc.vy = sw.launchUp;
      pc.vx = (dx / dH) * sw.launchForward;
      pc.vz = (dz / dH) * sw.launchForward;
    }
    this._setState('shoot');
    this._emit({ type: 'shoot', buildingId: b.id });
    return true;
  }

  /** Web travel: fire at the next anchor of the chain (skipping any that are blocked / not above her). */
  _shootHop(b) {
    const pc = this.pc, sw = this.cfg.swing, tr = this.travel, hand = this.hand();
    while (tr.hops.length) {
      const A = tr.hops[0].anchor;
      const d = Math.hypot(A.x - hand.x, A.y - hand.y, A.z - hand.z);
      if (A.y > hand.y + 0.4 && d < sw.maxAnchorDist && lineClear(this.hf, hand, A)) break; // mid-chain she has momentum: a level anchor still swings
      tr.hops.shift();
    }
    if (!tr.hops.length) return false;
    const A = tr.hops[0].anchor;
    const next = tr.hops[1] ? tr.hops[1].anchor : b.center;
    let ux = next.x - A.x, uz = next.z - A.z;
    const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
    tr.cur = tr.hops[0]; tr.dir = { x: ux, z: uz };
    const dx = A.x - hand.x, dz = A.z - hand.z, dH = Math.hypot(dx, dz) || 1;
    this.heading = Math.atan2(dx, dz);
    this.web = { phase: 'flying', anchor: { ...A }, kind: 'hop', t: 0 };
    this.targetBuilding = b;
    this.target = { x: A.x + ux * 7, y: A.y - 7.5, z: A.z + uz * 7 }; // the end of this arc: past the anchor, towards the next (low, so the next anchor is above her)
    if (this.state === 'wall') {
      const n = this.wallN;
      pc.vx = n.nx * 2.2 + (dx / dH) * sw.launchForward * 0.5; pc.vy = sw.launchUp * 0.6; pc.vz = n.nz * 2.2 + (dz / dH) * sw.launchForward * 0.5;
      this.reattach = this.cfg.wall.reattachCooldown;
      this._emit({ type: 'wallRelease', how: 'web' });
    } else if (this.state === 'ground' || this.state === 'dash') { // leap off the roof edge, carrying the sprint
      pc.vy = sw.launchUp;
      pc.vx = (dx / dH) * Math.max(sw.launchForward, Math.abs(pc.vx) + 1);
      pc.vz = (dz / dH) * Math.max(sw.launchForward, Math.abs(pc.vz) + 1);
      this._emit({ type: 'jump' });
    }
    pc.grounded = false;
    this._setState('shoot');
    this._emit({ type: 'shoot', buildingId: b.id, hop: true });
    return true;
  }

  /** Web travel: a short sprint towards the first anchor before the leap. */
  _dash(dt) {
    const pc = this.pc, tr = this.travel;
    if (!tr) { this._setState('ground'); return; }
    const b = this.world.byId[tr.goalId];
    const n = tr.hops[0] ? tr.hops[0].anchor : b.center;
    const dx = n.x - pc.x, dz = n.z - pc.z, l = Math.hypot(dx, dz) || 1;
    pc.update(dt, { dirX: dx / l, dirZ: dz / l, run: true, jump: false });
    this.heading = Math.atan2(dx, dz);
    if (this.t >= 0.5 || !pc.grounded) {
      if (!this._tryShoot()) { this.travel = null; this._setState(pc.grounded ? 'ground' : 'air'); }
    }
  }

  _shoot(dt, input) {
    const sw = this.cfg.swing, pc = this.pc;
    pc.update(dt, { dirX: 0, dirZ: 0 });
    this.web.t += dt;
    const hand = this.hand(), A = this.web.anchor;
    const dist = Math.hypot(A.x - hand.x, A.y - hand.y, A.z - hand.z);
    this.web.tipDist = Math.min(dist, sw.projectileSpeed * this.web.t);
    if (this.web.tipDist >= dist - 1e-6) {
      this.web.phase = 'attached';
      this.rope = { anchor: { ...A }, L: dist };
      pc.grounded = false;
      if (pc.vy < sw.attachTug) pc.vy = sw.attachTug; // the web's first tug: never start a swing resting on a roof
      this.swingTime = 0;
      this._setState('swing');
      this._emit({ type: 'attach', kind: this.web.kind, buildingId: this.targetBuilding.id });
    } else if (input.shoot || input.jump) {
      this._cancelWeb(); // second press cancels
    }
  }

  _cancelWeb() {
    this.web = null; this.rope = null;
    this._setState('air');
    this._emit({ type: 'release', reason: 'cancel' });
  }

  _release(reason) {
    this.web = null; this.rope = null;
    this._emit({ type: 'release', reason });
  }

  // ---- swing physics --------------------------------------------------------------------
  _swing(dt, input) {
    const steps = Math.ceil(dt / (1 / 240)), h = dt / steps;
    this._landed = null;
    for (let i = 0; i < steps && !this._landed; i++) this._swingStep(h, input);
    this.swingTime += dt;
    this._faceVelocity(dt, 6);

    if (this._landed) { this._release('ground'); this._land(this._landed.y, 0); return; }
    if (input.shoot || input.jump) { this.travel = null; this._release('manual'); this._setState('air'); return; } // Space / F lets go: momentum is kept
    if (input.wall && this._wallNear()) { this._release('wall'); this._setState('air'); this._tryAttach(true); return; }
    if (this.swingTime > this.cfg.swing.maxTime) { this.travel = null; this._release('timeout'); this._setState('air'); return; }
    const T = this.target, pc = this.pc;
    if (this.travel && this.travel.cur) { // web travel: let go once the arc has carried her past the anchor
      const A = this.rope.anchor, u = this.travel.dir;
      const past = (pc.x - A.x) * u.x + (pc.z - A.z) * u.z;
      if ((past > 2.5 && this.swingTime > 0.55) || this.swingTime > 2.6) {
        this.travel.hops.shift(); this.travel.cur = null; this.travel.chain = 0.08;
        this._release('hop');
        this._emit({ type: 'webRelease', how: 'hop' });
        this._setState('air');
      }
      return;
    }
    if (Math.hypot(T.x - pc.x, T.z - pc.z) < this.cfg.swing.arriveRadius && pc.y > T.y + 0.5) {
      this._release('arrive');
      this._setState('arrive');
    }
  }

  _swingStep(h, input) {
    const sw = this.cfg.swing, pc = this.pc, hand = this.cfg.player.hand;
    const A = this.rope.anchor, T = this.target;
    const px0 = pc.x, pz0 = pc.z, py0 = pc.y;

    // gravity
    let ax = 0, ay = -sw.gravity, az = 0;

    // assist: track a velocity pointing at a spot above the landing point (aims high to cancel sag)
    const dH = Math.hypot(T.x - pc.x, T.z - pc.z);
    const tx = T.x - pc.x, ty = T.y + sw.aimLift + sw.aimSlope * dH - pc.y, tz = T.z - pc.z;
    const d = Math.hypot(tx, ty, tz) || 1;
    const ds = clamp(0.9 * d, 8, sw.vMax);
    let gx = (tx / d * ds - pc.vx) * sw.guideK;
    let gy = (ty / d * ds - pc.vy) * sw.guideK;
    let gz = (tz / d * ds - pc.vz) * sw.guideK;
    const gm = Math.hypot(gx, gy, gz);
    if (gm > sw.guideAccelMax) { const k = sw.guideAccelMax / gm; gx *= k; gy *= k; gz *= k; }
    ax += gx; ay += gy; az += gz;

    // obstacle lookahead: keep ~2 m above whatever is coming (other rooftops), except the destination tower
    ay += this._obstacleLift(sw);

    // player steering (bounded)
    const side = ((input.turnL || input.strafeL) ? 1 : 0) - ((input.turnR || input.strafeR) ? 1 : 0);
    const fwd = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    ax += Math.cos(this.heading) * side * sw.steerAccel + Math.sin(this.heading) * fwd * sw.steerAccel * 0.5;
    az += -Math.sin(this.heading) * side * sw.steerAccel + Math.cos(this.heading) * fwd * sw.steerAccel * 0.5;

    // integrate (semi-implicit Euler) + drag
    pc.vx += ax * h; pc.vy += ay * h; pc.vz += az * h;
    const dr = 1 - sw.drag * h;
    pc.vx *= dr; pc.vy *= dr; pc.vz *= dr;
    const sp = Math.hypot(pc.vx, pc.vy, pc.vz);
    if (sp > sw.vMax * 1.4) { const k = (sw.vMax * 1.4) / sp; pc.vx *= k; pc.vy *= k; pc.vz *= k; }
    pc.x += pc.vx * h; pc.y += pc.vy * h; pc.z += pc.vz * h;

    // rope: inextensible. Constrain the HAND to the sphere of radius L around the anchor.
    const rx = pc.x - A.x, ry = pc.y + hand - A.y, rz = pc.z - A.z;
    const rd = Math.hypot(rx, ry, rz);
    this.tautSteps = (this.tautSteps || 0) + (rd > this.rope.L ? 1 : 0);
    this.swingSteps = (this.swingSteps || 0) + 1;
    if (rd > this.rope.L) {
      const nx = rx / rd, ny = ry / rd, nz = rz / rd;
      pc.x = A.x + nx * this.rope.L;
      pc.y = A.y + ny * this.rope.L - hand;
      pc.z = A.z + nz * this.rope.L;
      const vr = pc.vx * nx + pc.vy * ny + pc.vz * nz;
      if (vr > 0) { pc.vx -= nx * vr; pc.vy -= ny * vr; pc.vz -= nz * vr; }
    }
    this.rope.L = Math.max(sw.minRope, this.rope.L - sw.reelSpeed * h);

    this._collide(px0, pz0, py0);
  }

  /**
   * Upward acceleration needed to clear buildings ahead: samples the heightfield along the horizontal
   * velocity (time-based horizon) AND to both sides (so corners are cleared), then holds an altitude
   * `clearance` above the tallest thing found. The destination tower counts at roof height, not mast height.
   */
  _obstacleLift(sw) {
    const pc = this.pc, hf = this.hf;
    const sp = Math.hypot(pc.vx, pc.vz);
    if (sp < 1) return 0;
    const dx = pc.vx / sp, dz = pc.vz / sp;
    const la = clamp(sp * sw.lookaheadTime, 6, 32);
    const tb = this.targetBuilding && this.targetBuilding.bounds;
    let maxH = -Infinity;
    for (let s = 0; s <= la; s += 0.5) {
      for (const side of [-sw.lookaheadWidth, 0, sw.lookaheadWidth]) {
        const x = pc.x + dx * s - dz * side, z = pc.z + dz * s + dx * side;
        const inTarget = tb && x > tb.minX - 0.3 && x < tb.maxX + 0.3 && z > tb.minZ - 0.3 && z < tb.maxZ + 0.3;
        const h = inTarget ? this.targetBuilding.roofY : hf.heightAt(x, z);
        if (h > maxH) maxH = h;
      }
    }
    const need = maxH + sw.clearance;
    if (!(need > pc.y)) return 0;
    // altitude hold: cancel gravity, then PD towards the clearance height
    return clamp(sw.gravity + (need - pc.y) * 6 - pc.vy * 2, 0, sw.gravity * 2.2);
  }

  /** Horizontal wall collision (slide by axis) + landing, shared by swing / arrive. */
  _collide(px0, pz0, py0) {
    const pc = this.pc;
    if (pc.support(pc.x, pc.z, pc.y) === -Infinity) {
      if (pc.support(pc.x, pz0, pc.y) > -Infinity) { pc.z = pz0; pc.vz = 0; }
      else if (pc.support(px0, pc.z, pc.y) > -Infinity) { pc.x = px0; pc.vx = 0; }
      else { pc.x = px0; pc.z = pz0; pc.vx = 0; pc.vz = 0; }
    }
    const s = pc.support(pc.x, pc.z, py0);
    // landing needs the CENTRE over the surface (a ring-only brush of a roof lip is not a landing)
    if (s > -Infinity && pc.vy <= 0 && pc.y <= s && this.hf.heightAt(pc.x, pc.z) >= s - 0.3) this._landed = { y: s };
  }

  // ---- arrival + landing ---------------------------------------------------------------
  _arrive(dt) {
    const T = this.target, pc = this.pc;
    const steps = Math.ceil(dt / (1 / 240)), h = dt / steps;
    this._landed = null;
    for (let i = 0; i < steps && !this._landed; i++) {
      const px0 = pc.x, pz0 = pc.z, py0 = pc.y;
      const dx = T.x - pc.x, dz = T.z - pc.z, dH = Math.hypot(dx, dz);
      const vH = dH > 0.05 ? Math.min(dH * 2.6, this.fastArrive ? 15 : 7) : 0;
      const wx = dH > 0.05 ? (dx / dH) * vH : 0, wz = dH > 0.05 ? (dz / dH) * vH : 0;
      const yT = dH > 1.4 ? T.y + 1.4 + 0.3 * dH : T.y - 0.5; // hover in, then settle onto the roof
      const wy = clamp((yT - pc.y) * 2.2, -5.5, 6);
      const k = 1 - Math.exp(-7 * h);
      pc.vx += (wx - pc.vx) * k; pc.vy += (wy - pc.vy) * k; pc.vz += (wz - pc.vz) * k;
      pc.x += pc.vx * h; pc.y += pc.vy * h; pc.z += pc.vz * h;
      this._collide(px0, pz0, py0);
    }
    this._faceVelocity(dt, 5);
    if (this._landed) { this.fastArrive = false; this._land(this._landed.y, 0); return; }
    if (this.t > 6) { this.fastArrive = false; this._setState('air'); }
  }

  _land(y, impactSpeed, arriving = true) {
    const pc = this.pc;
    pc.y = y; pc.grounded = true;
    if (arriving) { pc.vx = pc.vy = pc.vz = 0; this.landDur = this.cfg.swing.landTime; }
    else { pc.vx *= 0.3; pc.vz *= 0.3; pc.vy = 0; }
    this._setState('landing');
    this._emit({ type: 'land', hard: true, impact: impactSpeed, buildingId: arriving && this.targetBuilding ? this.targetBuilding.id : null });
  }

  _wallNear() {
    return !!findWallAhead(this.hf, this.pc.x, this.chestY, this.pc.z, this.heading, 3.0, 50);
  }

  _onRoofOf(b) {
    const pc = this.pc, e = 0.4;
    return Math.abs(pc.y - b.roofY) < 0.6 &&
      pc.x > b.bounds.minX - e && pc.x < b.bounds.maxX + e && pc.z > b.bounds.minZ - e && pc.z < b.bounds.maxZ + e;
  }

  _faceVelocity(dt, rate) {
    const pc = this.pc;
    if (Math.hypot(pc.vx, pc.vz) > 1.5) {
      const target = Math.atan2(pc.vx, pc.vz);
      this.heading = wrap(this.heading + wrap(target - this.heading) * (1 - Math.exp(-rate * dt)));
    }
  }

  /** Nearest standable street position (spiral search), used when the body is wedged below the street. */
  _unstick() {
    const pc = this.pc, g = this.world.ground;
    for (let r = 0.4; r < 8; r += 0.4) {
      for (let a = 0; a < 360; a += 30) {
        const x = pc.x + Math.cos((a * Math.PI) / 180) * r, z = pc.z + Math.sin((a * Math.PI) / 180) * r;
        if (pc.support(x, z, g) > -Infinity) {
          pc.x = x; pc.z = z; pc.y = g; pc.vx = pc.vy = pc.vz = 0; pc.grounded = true;
          this._dropWebsNow(); this._setState('ground');
          this._emit({ type: 'unstick' });
          return;
        }
      }
    }
  }

  /** Back to the starting wall (the R key, or if she somehow leaves the world). */
  respawn() {
    this.hangAtHome();
    this._emit({ type: 'respawn' });
    return this._events;
  }
}

installFreeWebs(Character);
