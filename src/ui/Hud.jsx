import React, { useEffect, useState } from 'react';
import Decode from './Decode.jsx';

// Short context hints: [key, action] pairs rendered as key chips inside one sci-fi bar. Shown for a few seconds after the
// state changes, then they fade out so the screen stays clean.
const hints = (touch) => (touch ? {
  wall: [['WEB', 'launch off'], ['STICK', 'climb']],
  ground: [['WEB', 'shoot at a pole or roof']],
  air: [['WEB', 'shoot a web']],
  free: [['STICK', 'steer'], ['BOOST', 'pump'], ['WEB', 'let go']],
  swing: [['STICK', 'steer'], ['JUMP', 'let go']],
} : {
  wall: [['LMB / RMB', 'web'], ['W / S', 'climb'], ['A / D', 'sideways'], ['SPACE', 'jump off']],
  ground: [['F', 'web-travel'], ['LMB / RMB', 'web'], ['SPACE', 'jump'], ['SHIFT', 'run']],
  air: [['LMB / RMB', 'shoot a web']],
  free: [['WASD', 'steer'], ['SHIFT', 'boost'], ['SPACE', 'let go']],
  swing: [['A / D', 'steer'], ['SPACE', 'let go']],
});
const CONTROLS = [['W A S D', 'move'], ['MOUSE', 'look'], ['LMB', 'left web'], ['RMB', 'right web'], ['SPACE', 'jump / let go'], ['SHIFT', 'sprint / boost'], ['E', 'wall'], ['F', 'web-travel'], ['1–4', 'choose tower'], ['R', 'back to start']];
const PH = { flying: 'firing', attached: 'attached', fading: 'released' };

const CHAR_NOTE = {
  placeholder: 'Character: simple placeholder figure (no model configured in src/config.js)',
  'model-failed': 'Character model failed to load: showing the placeholder (see the browser console)',
  'model-no-animations': 'Character model loaded, but no clip names matched: it will not animate',
};

export default function Hud({ hud, info, hidden, onSelect, onShoot, onMute, onVolume, onTrees, onRespawn, onEnter, onBack, opening, bootDelay = 0, cue }) {
  const h = hud;
  const hint = hints(h.touch)[h.state] || null;
  const [showKeys, setShowKeys] = useState(false);
  // the boot-in timing is fixed when the HUD mounts: on the city's first opening it waits for the title card
  const [boot] = useState(() => ({ opening: !!opening, d: bootDelay }));
  const ms = (t) => (boot.d + t) * 1000; // a panel's boot time (the CSS uses the same offsets) in ms
  useEffect(() => {
    if (!boot.opening || hidden) return;
    cue?.('hudPower', boot.d);
    [0.15, 0.35, 0.55, 0.65, 0.75, 0.85].forEach((t, i) => cue?.('hudBlip', boot.d + t + 0.12, { pitch: 1 + i * 0.08 }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = Math.min(100, Math.round(((h.speed || 0) / (h.vMax || 34)) * 100));
  const aimClass = !h.aim ? 'idle' : h.aim.ok ? (h.aim.kind === 'anchor' ? 'anchor' : 'ok') : 'bad';
  return (
    <div key={hidden ? 'off' : 'on'} className={`hud${h.touch ? ' touch-ui' : ''}${hidden ? '' : ' boot'}`} aria-hidden={hidden} style={{ visibility: hidden ? 'hidden' : 'visible', '--bd': `${boot.d}s` }}>
      {/* destination card */}
      <div className="dest" style={{ '--accent': h.selectedColor }}>
        <div className="dest-top">
          <svg className="dest-arrow" width="34" height="34" viewBox="-17 -17 34 34" style={{ transform: `rotate(${h.bearing}rad)` }} aria-label="Direction to the selected building">
            <polygon points="0,-13 10,11 0,6 -10,11" fill="currentColor" />
          </svg>
          <div>
            <Decode className="dest-kicker" text="OBJECTIVE" delay={ms(0.3)} dur={450} />
            <Decode className="dest-name" text={h.selectedLabel} delay={ms(0.4)} dur={600} />
          </div>
        </div>
        <div className="dest-meta">{Math.round(h.dist)} m{h.objective && h.objective.remaining > 0 ? ` · ${h.objective.remaining} swing${h.objective.remaining > 1 ? 's' : ''} to go` : ''}</div>
        {h.objective && h.objective.arrived && <div className="dest-next ok">You are here · ENTER to open</div>}
        <div className="prog" aria-label="Progress">
          <div className="prog-row"><Decode text="TOWERS" delay={ms(0.5)} dur={400} /><b>{h.visited.length} / {info.buildings.length}</b></div>
          <div className="prog-bar"><i style={{ width: `${(h.visited.length / info.buildings.length) * 100}%` }} /></div>
        </div>
        <button className="go" disabled={!h.canShoot} onClick={onShoot}>Web-swing there <kbd>F</kbd></button>
        {h.onRoofOf && h.onRoofOf !== 'home' && h.state === 'ground' && (
          <button className="go enter" onClick={onEnter}>Open {h.onRoofOf.toUpperCase()} <kbd>ENTER</kbd></button>
        )}
      </div>

      {onBack && (
        <button className="hud-back" onClick={onBack} aria-label="Back to the home page">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>Back
        </button>
      )}

      {/* building chooser: keyboard 1-4 / click; also an accessible alternative to clicking in the 3D view */}
      <div className="chooser" role="group" aria-label="Choose a destination">
        {info.buildings.map((b, i) => (
          <button key={b.id} className={b.id === h.selectedId ? 'chip on' : 'chip'} style={{ '--accent': b.color }} onClick={() => onSelect(b.id)}>
            <span className="chip-key">{i + 1}</span><Decode text={b.label} delay={ms(0.45 + i * 0.07)} dur={420} />
          </button>
        ))}
      </div>

      {h.hover && (
        <div className="hover-tip" style={{ left: h.hover.x, top: h.hover.y, '--accent': h.hover.color }} aria-hidden="true">
          <b>{h.hover.label}</b><span>click to web-swing</span>
        </div>
      )}
      {h.pointerMode && !h.touch && <div className={`xhair ${aimClass}`} aria-hidden="true"><i /></div>}
      {h.touch && <div className={`xhair ${aimClass}`} aria-hidden="true"><i /></div>}
      {h.lockHint && <div className="hint lock"><span className="hk"><kbd>CLICK</kbd>aim with the mouse</span><span className="hk"><kbd>ESC</kbd>release</span></div>}
      <div className="web-state" aria-label="Web status">
        <span className={`ws l ${h.webs.L || ''}`}>L <em>{PH[h.webs.L] || 'ready'}</em></span>
        <span className={`ws r ${h.webs.R || ''}`}>R <em>{PH[h.webs.R] || 'ready'}</em></span>
      </div>
      <div className={`momentum${h.boosting ? ' boost' : ''}`} aria-label="Momentum">
        <div className="m-top"><Decode text="MOMENTUM" delay={ms(0.65)} dur={420} /><b>{Math.round(h.speed || 0)} m/s{h.boosting ? ' · BOOST' : ''}</b></div>
        <div className="m-bar"><i style={{ width: `${pct}%` }} /></div>
      </div>
      {hint && <div className="hint" key={h.state}>{hint.map(([k, a]) => <span className="hk" key={k}><kbd>{k}</kbd>{a}</span>)}</div>}
      {h.toast && <div className="toast" role="status">{h.toast}</div>}
      {h.banner && <div className="banner" style={{ '--accent': h.banner.color }}>{h.banner.text}</div>}

      {!h.touch && (
        <div className={`controls-mini${showKeys ? ' open' : ''}`}>
          <button className="keys-toggle" onClick={() => setShowKeys((v) => !v)} aria-expanded={showKeys}>{showKeys ? '✕ CLOSE' : '⌨ CONTROLS'}</button>
          {showKeys && <div className="keys-list">{CONTROLS.map(([k, a]) => <span key={k}><kbd>{k}</kbd>{a}</span>)}</div>}
        </div>
      )}

      <div className="toolbar">
        <button onClick={onMute} aria-pressed={!h.muted}>{h.muted ? '🔇 Sound off' : '🔊 Sound on'}</button>
        <label className="vol" title="Master volume">
          <span>Vol</span>
          <input type="range" min="0" max="100" value={Math.round((h.volume ?? 0.7) * 100)} onChange={(e) => onVolume(Number(e.target.value) / 100)} aria-label="Master volume" />
        </label>
        <button onClick={onRespawn}>Back to start</button>
        {info.heavyMeshes > 0 && <button onClick={onTrees}>{h.heavyVisible ? 'Hide street trees' : 'Show street trees'}</button>}
        <span className="stat">{h.fps} fps</span>
      </div>

      {CHAR_NOTE[h.characterStatus] && <div className="char-note">{CHAR_NOTE[h.characterStatus]}</div>}
    </div>
  );
}
