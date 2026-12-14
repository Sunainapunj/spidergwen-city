import React from 'react';
import { PROFILE } from '../data/content.js';

const fade = (p, a, b) => {
  // 0 -> 1 over [a, a+0.08], holds, 1 -> 0 over [b-0.08, b]
  const up = Math.min(1, Math.max(0, (p - a) / 0.08));
  const down = Math.min(1, Math.max(0, (b - p) / 0.08));
  return Math.min(up, down);
};

export default function IntroOverlay({ progress, onSkip }) {
  const p = progress;
  return (
    <div className="intro" aria-live="polite">
      <div className="intro-id" style={{ opacity: fade(p, 0.03, 0.62) * 0.9 }}>
        <div className="intro-name">{PROFILE.name}</div>
        <div className="intro-role">{PROFILE.role}</div>
        <div className="intro-role">{PROFILE.role2}</div>
      </div>
      <div className="intro-welcome" style={{ opacity: fade(p, 0.45, 1.01) }}>{PROFILE.welcome}</div>
      <div className="intro-controls" style={{ opacity: fade(p, 0.62, 1.01) }}>
        <div><kbd>LMB</kbd> / <kbd>RMB</kbd> LEFT / RIGHT WEB</div>
        <div><kbd>W A S D</kbd> MOVE · <kbd>MOUSE</kbd> LOOK</div>
        <div><kbd>SPACE</kbd> JUMP · <kbd>SHIFT</kbd> SPRINT / BOOST</div>
      </div>
      <button className="skip" onClick={onSkip}>Skip intro <kbd>Enter</kbd></button>
    </div>
  );
}
