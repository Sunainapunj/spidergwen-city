import React, { useEffect, useRef, useState } from 'react';
import { PROFILE } from '../data/content.js';
import { VenomButton } from '../components/ui/venom-button';

/** A small spider emblem (drawn here, not traced from any logo): body, head and eight bent legs. */
export function SpiderMark({ className }) {
  const legs = [[-1, -1.0], [-1, -0.35], [-1, 0.3], [-1, 0.95], [1, -1.0], [1, -0.35], [1, 0.3], [1, 0.95]];
  return (
    <svg className={className} viewBox="-32 -32 64 64" aria-hidden="true">
      {legs.map(([sx, k], i) => {
        const y0 = k * 6, kneeX = sx * 15, kneeY = y0 - 9 + Math.abs(k) * 4, footX = sx * 24, footY = y0 + k * 12 + 6;
        return <polyline key={i} points={`${sx * 3},${y0} ${kneeX},${kneeY} ${footX},${footY}`} fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />;
      })}
      <ellipse cx="0" cy="-8" rx="4.2" ry="4.6" fill="currentColor" />
      <ellipse cx="0" cy="6" rx="6.2" ry="10" fill="currentColor" />
    </svg>
  );
}

/** A fine fan of spider web for the top-right corner: radial threads plus sagging rings. */
function Web({ className }) {
  const R = [60, 120, 185, 255, 330, 410], A = [90, 105, 120, 135, 150, 165, 180].map((d) => (d * Math.PI) / 180);
  const pt = (r, a) => `${(500 + Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
  return (
    <svg className={className} viewBox="0 0 500 500" aria-hidden="true">
      {A.map((a, i) => <line key={i} x1="500" y1="0" x2={500 + Math.cos(a) * 520} y2={Math.sin(a) * 520} />)}
      {R.map((r) => (
        <path key={r} d={A.slice(1).reduce((d, a, i) => { const m = (A[i] + a) / 2; return `${d} Q ${pt(r * 0.88, m)} ${pt(r, a)}`; }, `M ${pt(r, A[0])}`)} />
      ))}
    </svg>
  );
}

// Hero page: the Spider-Gwen key art full bleed, quiet editorial type in the Gwen palette (white, ink, pink, teal),
// and one call to action that waits for the city to finish loading.
export default function Hero({ image, progress, ready, error, onBegin, onDone, onPhase }) {
  const root = useRef(null);
  const [host, setHost] = useState(null);
  // idle -> flooding (black slime pours out of the button over the page) -> reveal (the city starts behind it and the
  // slime recedes into the button, uncovering it) -> gone (the hero fades and unmounts)
  const [phase, setPhase] = useState('idle');
  const phaseRef = useRef('idle');
  const pct = Math.round(progress * 100);
  const go = (p) => { phaseRef.current = p; setPhase(p); onPhase?.(p); };

  useEffect(() => { setHost(root.current); }, []);

  const enter = () => {
    if (!ready || phaseRef.current !== 'idle') return;
    go('flooding');
    // safety net: if the slime never reports "flooded" (e.g. a lost WebGL context), go in anyway
    setTimeout(() => { if (phaseRef.current === 'flooding') { onBegin(); go('gone'); setTimeout(onDone, 450); } }, 6000);
  };

  const onFlood = (state) => {
    if (state === 'flooded' && phaseRef.current === 'flooding') {
      onBegin(); // the city's fly-in starts under the slime
      go('reveal');
      setTimeout(() => root.current?.querySelector('.venom-btn')?.click(), 250); // second click: the slime recedes
    } else if (state === 'idle' && phaseRef.current === 'reveal') {
      go('gone');
      setTimeout(onDone, 450);
    }
  };

  // mouse parallax: the art and the type drift in opposite directions
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const move = (e) => {
      const x = e.clientX / window.innerWidth - 0.5, y = e.clientY / window.innerHeight - 0.5;
      el.style.setProperty('--mx', x.toFixed(3));
      el.style.setProperty('--my', y.toFixed(3));
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);

  return (
    <section ref={root} className={`hero ${phase}`} aria-label={`Portfolio of ${PROFILE.name}`}>
      <div className="hero-comic" aria-hidden="true" /> {/* the comic-page feature, shaded, behind everything */}
      <div className="hero-art" style={{ backgroundImage: `url(${image})` }} aria-hidden="true" />
      <div className="hero-grain" aria-hidden="true" />


      <div className="hero-copy">
        <h1 className="hero-title">
          <span className="ht-line">PRODUCT</span>
          <span className="ht-line">DESIGNER<span className="dot">.</span></span>
        </h1>
        <div className="hero-role">{PROFILE.role2}</div>

        {error ? (
          <div className="hero-error"><strong>Couldn’t start the city.</strong> {error.message}</div>
        ) : (
          <div className="hero-cta-wrap">
            <VenomButton
              portalTarget={host}
              zIndex={2}
              flood={ready}
              onFloodChange={onFlood}
              onClick={() => { if (phaseRef.current === 'idle') enter(); }}
              className="hero-venom"
              style={{ width: 300, height: 66 }}
            >
              {ready ? 'ENTER THE CITY' : `LOADING THE CITY · ${pct}%`}
            </VenomButton>
          </div>
        )}
      </div>

      <footer className="hero-foot">
        <span>© {new Date().getFullYear()} {PROFILE.name}</span>
      </footer>
      <div className="hero-flash" aria-hidden="true" />
    </section>
  );
}
