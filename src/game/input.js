// DOM input for the game.
//   keyboard: WASD / arrows + Space + Shift + E + F + Q (left web) + C (right web)
//   mouse:    click the canvas to capture the pointer (mouse-look); LEFT button = left web, RIGHT button = right web,
//             both held while pressed, released with the button. Without pointer lock the cursor itself is the aim point.
//   touch:    a virtual joystick, camera drag and web / jump buttons are DOM overlays (ui/TouchControls.jsx) that call
//             the touch* methods below; this class only stores their state.

const PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);

export class InputManager {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{onClick?:(ndc:{x:number,y:number})=>void, onHover?:(ndc:{x:number,y:number}|null)=>void}} handlers
   */
  constructor(canvas, handlers = {}) {
    this.canvas = canvas;
    this.h = handlers;
    this.down = new Set();
    this.pressed = new Set();
    this.enabled = true;
    this._downAt = null;
    this.mouse = { L: false, R: false };
    this.key = { L: false, R: false }; // Q / C
    this.touch = { L: false, R: false, boost: false, stick: { x: 0, y: 0 }, active: false };
    this.locked = false;
    this.lockEnabled = new URLSearchParams(window.location.search).get('lock') !== '0';
    this.cursor = { x: 0, y: 0 }; // last pointer position as NDC (aim point when the pointer is not locked)
    this.look = { dx: 0, dy: 0 }; // accumulated mouse / drag look delta (pixels) since the last consumeLook()
    this._jumpTouch = false;

    this._ndc = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1) };
    };
    this._onKeyDown = (e) => {
      if (!this.enabled) return;
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      if (PREVENT.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
      if (e.code === 'KeyQ') this.key.L = true;
      if (e.code === 'KeyC') this.key.R = true;
    };
    this._onKeyUp = (e) => { this.down.delete(e.code); if (e.code === 'KeyQ') this.key.L = false; if (e.code === 'KeyC') this.key.R = false; };
    this._onBlur = () => { this.down.clear(); this.mouse.L = this.mouse.R = false; };
    this._onMouseDown = (e) => {
      if (!this.enabled) return;
      this._downAt = { x: e.clientX, y: e.clientY };
      if (e.pointerType === 'touch') return;
      // the first click captures the pointer (mouse-look) and is NOT a web shot
      if (!this.locked && this.lockEnabled && this.canvas.requestPointerLock && document.pointerLockElement !== this.canvas) {
        try { const r = this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* unsupported: cursor aim */ }
        this._downAt = null; // this click only captures the pointer
        return;
      }
      if (e.button === 0) this.mouse.L = true;
      if (e.button === 2) this.mouse.R = true;
    };
    this._onMouseUp = (e) => {
      if (e.button === 0) this.mouse.L = false;
      if (e.button === 2) this.mouse.R = false;
      if (!this.enabled || !this._downAt) return;
      const moved = Math.hypot(e.clientX - this._downAt.x, e.clientY - this._downAt.y);
      this._downAt = null;
      if (!this.locked && moved < 6 && e.button === 0) this.h.onClick?.(this._ndc(e));
    };
    this._onMove = (e) => {
      if (!this.enabled) return;
      if (this.locked) { this.look.dx += e.movementX || 0; this.look.dy += e.movementY || 0; return; }
      this.cursor = this._ndc(e);
      this.h.onHover?.(this.cursor);
    };
    this._onLeave = () => this.h.onHover?.(null);
    this._onContext = (e) => e.preventDefault(); // right button is the right web, never a browser menu
    this._onLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) this.mouse.L = this.mouse.R = false;
      this.h.onLock?.(this.locked);
    };
  }

  /** Mouse / drag look since the last call, in pixels (positive dx = look right, dy = look down). */
  consumeLook() { const d = { dx: this.look.dx, dy: this.look.dy }; this.look.dx = this.look.dy = 0; return d; }
  /** Add a camera-drag delta from the touch overlay. */
  addLook(dx, dy) { this.look.dx += dx; this.look.dy += dy; }
  touchStick(x, y) { this.touch.stick.x = x; this.touch.stick.y = y; this.touch.active = x !== 0 || y !== 0; }
  touchWeb(side, on) { this.touch[side] = !!on; }
  touchBoost(on) { this.touch.boost = !!on; }
  touchJump() { this.pressed.add('Space'); }
  /** Held state of a web button from any device. */
  webHeld(side) { return this.mouse[side] || this.key[side] || this.touch[side]; }
  /** Normalised movement vector in (right, forward) camera space from keyboard + joystick, length <= 1. */
  moveVector() {
    let x = (this.isDown('KeyD') ? 1 : 0) - (this.isDown('KeyA') ? 1 : 0) + this.touch.stick.x;
    let y = (this.isDown('KeyW', 'ArrowUp') ? 1 : 0) - (this.isDown('KeyS', 'ArrowDown') ? 1 : 0) + this.touch.stick.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }

  attach() {
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    this.canvas.addEventListener('mousedown', this._onMouseDown);
    this.canvas.addEventListener('mouseleave', this._onLeave);
    this.canvas.addEventListener('contextmenu', this._onContext);
    window.addEventListener('mouseup', this._onMouseUp);
    document.addEventListener('pointerlockchange', this._onLockChange);
    document.addEventListener('mousemove', this._onMove);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    this.canvas.removeEventListener('mouseleave', this._onLeave);
    this.canvas.removeEventListener('contextmenu', this._onContext);
    window.removeEventListener('mouseup', this._onMouseUp);
    document.removeEventListener('pointerlockchange', this._onLockChange);
    document.removeEventListener('mousemove', this._onMove);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
  }

  /** Disabled while the portfolio panel is open. */
  setEnabled(on) {
    this.enabled = on;
    if (!on) { this.down.clear(); this.pressed.clear(); this.mouse.L = this.mouse.R = false; this.touch.L = this.touch.R = false; if (document.pointerLockElement === this.canvas) document.exitPointerLock?.(); }
  }

  isDown(...codes) { return codes.some((c) => this.down.has(c)); }
  wasPressed(...codes) { return codes.some((c) => this.pressed.has(c)); }
  endFrame() { this.pressed.clear(); }
}
