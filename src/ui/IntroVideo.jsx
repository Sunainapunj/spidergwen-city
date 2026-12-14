import React, { useEffect, useRef, useState } from 'react';
import { PROFILE } from '../data/content.js';
import { SpiderMark } from './Hero.jsx';

// The portfolio's opening: the trailer, full screen, every time someone opens the site.
// It tries to play with sound. Browsers that block sound get it muted plus a "Sound on" button.
// Browsers that block all autoplay (e.g. Safari in Low Power Mode) get a play button: the trailer is never skipped silently.
export default function IntroVideo({ src, onDone }) {
  const ref = useRef(null);
  const bar = useRef(null);
  const [muted, setMuted] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const done = useRef(false);

  const finish = () => {
    if (done.current) return;
    done.current = true;
    setLeaving(true);
    setTimeout(onDone, 800);
  };

  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    v.muted = false;
    v.play().catch(() => {
      v.muted = true; setMuted(true);
      v.play().catch(() => setBlocked(true));
    });
    const onKey = (e) => { if (e.code === 'Enter' || e.code === 'Escape') { e.preventDefault(); finish(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playWithSound = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = false; setMuted(false); setBlocked(false);
    v.play().catch(() => {});
  };

  const onTime = () => {
    const v = ref.current;
    if (v && bar.current && v.duration) bar.current.style.setProperty('--t', (v.currentTime / v.duration).toFixed(4));
  };

  return (
    <div className={leaving ? 'intro-video leaving' : 'intro-video'} onClick={() => { if (muted) playWithSound(); }}>
      <video ref={ref} src={src} playsInline preload="auto" onEnded={finish} onError={finish} onTimeUpdate={onTime} />
      <div className="iv-vignette" aria-hidden="true" />
      {blocked && (
        <button className="iv-play" onClick={(e) => { e.stopPropagation(); playWithSound(); }}>
          <span>
            <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 0.5 L9.5 5 L1 9.5 Z" fill="currentColor" /></svg>
            Play intro
          </span>
        </button>
      )}
      <div className="iv-ui">
        <div className="iv-mark"><SpiderMark /><span>{PROFILE.name}</span></div>
        <div className="iv-progress" ref={bar}><i /></div>
        {muted && !blocked && (
          <button className="iv-btn" onClick={(e) => { e.stopPropagation(); playWithSound(); }}>Sound on</button>
        )}
        <button className="iv-btn" onClick={(e) => { e.stopPropagation(); finish(); }}>Skip <kbd>Enter</kbd></button>
      </div>
    </div>
  );
}
