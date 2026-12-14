import React, { useEffect, useRef, useState } from 'react';

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#/<>*+';
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Game-style text reveal: the label "decodes" out of random glyphs, left to right. On mount it waits `delay` ms; when the
// text changes later (e.g. a new objective) it re-decodes quickly. Screen readers always get the real text.
export default function Decode({ text, delay = 0, dur = 650, className }) {
  const str = String(text ?? '');
  const [out, setOut] = useState(() => (reduced() ? str : str.replace(/\S/g, ' ')));
  const mounted = useRef(false);
  useEffect(() => {
    if (reduced()) { setOut(str); return undefined; }
    const wait = mounted.current ? 0 : delay;
    const length = mounted.current ? Math.min(dur, 320) : dur;
    mounted.current = true;
    let raf = 0, last = 0;
    const start = performance.now() + wait;
    const tick = (now) => {
      const p = (now - start) / length;
      if (p >= 1) { setOut(str); return; }
      if (p >= 0 && now - last > 38) {
        last = now;
        const solid = Math.floor(p * str.length);
        setOut(Array.from(str, (c, i) => (c === ' ' ? ' ' : i < solid ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join(''));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [str]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className={className}>
      <span aria-hidden="true">{out}</span>
      <span className="sr-only">{str}</span>
    </span>
  );
}
