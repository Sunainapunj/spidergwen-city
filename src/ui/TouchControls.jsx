import React, { useRef, useCallback } from 'react';

// On-screen controls for phones / tablets: a virtual joystick (left), camera drag (anywhere on the right half that is not a
// button), LEFT WEB / RIGHT WEB hold buttons, JUMP, BOOST and a RELEASE button. All hit areas are >= 64 px.
// It only talks to the game through game.input (touchStick / touchWeb / touchBoost / touchJump / addLook) and game.releaseWebs().
const R = 56; // joystick travel radius, px

export default function TouchControls({ game }) {
  const stick = useRef({ id: null, cx: 0, cy: 0 });
  const knob = useRef(null);
  const look = useRef({ id: null, x: 0, y: 0 });
  const inp = () => game()?.input;

  const onStickDown = useCallback((e) => {
    const r = e.currentTarget.getBoundingClientRect();
    stick.current = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    e.currentTarget.setPointerCapture(e.pointerId);
    onStickMove(e);
  }, []);
  const onStickMove = (e) => {
    if (stick.current.id !== e.pointerId) return;
    let dx = e.clientX - stick.current.cx, dy = e.clientY - stick.current.cy;
    const l = Math.hypot(dx, dy);
    if (l > R) { dx = (dx / l) * R; dy = (dy / l) * R; }
    if (knob.current) knob.current.style.transform = `translate(${dx}px, ${dy}px)`;
    inp()?.touchStick(dx / R, -dy / R); // up on screen = forward
  };
  const onStickUp = (e) => {
    if (stick.current.id !== e.pointerId) return;
    stick.current.id = null;
    if (knob.current) knob.current.style.transform = 'translate(0,0)';
    inp()?.touchStick(0, 0);
  };

  const onLookDown = (e) => { look.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onLookMove = (e) => {
    if (look.current.id !== e.pointerId) return;
    inp()?.addLook(e.clientX - look.current.x, e.clientY - look.current.y);
    look.current.x = e.clientX; look.current.y = e.clientY;
  };
  const onLookUp = (e) => { if (look.current.id === e.pointerId) look.current.id = null; };

  const hold = (side) => ({
    onPointerDown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.classList.add('on'); inp()?.touchWeb(side, true); },
    onPointerUp: (e) => { e.currentTarget.classList.remove('on'); inp()?.touchWeb(side, false); },
    onPointerCancel: (e) => { e.currentTarget.classList.remove('on'); inp()?.touchWeb(side, false); },
  });
  const boost = {
    onPointerDown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.classList.add('on'); inp()?.touchBoost(true); },
    onPointerUp: (e) => { e.currentTarget.classList.remove('on'); inp()?.touchBoost(false); },
    onPointerCancel: (e) => { e.currentTarget.classList.remove('on'); inp()?.touchBoost(false); },
  };

  return (
    <div className="touch" aria-label="Touch controls">
      <div className="touch-look" onPointerDown={onLookDown} onPointerMove={onLookMove} onPointerUp={onLookUp} onPointerCancel={onLookUp} />
      <div className="touch-stick" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp} role="application" aria-label="Move joystick">
        <div className="touch-knob" ref={knob} />
      </div>
      <div className="touch-btns">
        <button className="tb web l" {...hold('L')} aria-label="Left web (hold)">LEFT<br />WEB</button>
        <button className="tb web r" {...hold('R')} aria-label="Right web (hold)">RIGHT<br />WEB</button>
        <button className="tb jump" onPointerDown={() => inp()?.touchJump()} aria-label="Jump">JUMP</button>
        <button className="tb boost" {...boost} aria-label="Boost (hold)">BOOST</button>
        <button className="tb rel" onPointerDown={() => game()?.releaseWebs()} aria-label="Release both webs">LET<br />GO</button>
      </div>
    </div>
  );
}
