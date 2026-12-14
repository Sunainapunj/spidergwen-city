import React, { useEffect, useRef } from 'react';
import NavName from './NavName.jsx';
import { SECTIONS } from '../data/content.js';
import LandscapeBg from '../components/ui/landscape-bg.jsx';

// Shared frame for the full-screen section pages (Projects, Work): reading progress bar, travel buttons to the other
// sections, a close button (Esc is handled in App), the scrolling body, and the reveal-on-scroll for `.ab-rv` blocks.
export default function PageShell({ id, label, onClose, onTravel, closeLabel = 'Back', background, children }) {
  const scroller = useRef(null);
  const bar = useRef(null);
  const closeRef = useRef(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  useEffect(() => {
    const el = scroller.current; if (!el) return undefined;
    const onScroll = () => {
      const max = el.scrollHeight - el.clientHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? el.scrollTop / max : 0})`;
    };
    const onMove = (e) => {
      const card = e.target.closest?.('.ab-glow'); if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`); card.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('pointermove', onMove, { passive: true });
    let io;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { root: el, threshold: 0.06 });
      el.querySelectorAll('.ab-rv').forEach((n) => io.observe(n));
    } else el.querySelectorAll('.ab-rv').forEach((n) => n.classList.add('in'));
    return () => { el.removeEventListener('scroll', onScroll); el.removeEventListener('pointermove', onMove); io?.disconnect(); };
  }, []);
  return (
    <div className={`about-scene pg-scene pg-${id}`} role="dialog" aria-modal="true" aria-label={label}>
      {background || <LandscapeBg className="ab-land" />}
      <div className="ab-progressbar" aria-hidden="true"><i ref={bar} /></div>
      <div className="ab-top">
        {onTravel && (
          <nav className="ct-travel" aria-label="Other sections">
            {['about', 'projects', 'work', 'contact'].filter((s) => s !== id).map((s) => <button key={s} onClick={() => onTravel(s)}><NavName id={s} /></button>)}
          </nav>
        )}
        <button ref={closeRef} className="ct-close" onClick={onClose}>{closeLabel} <kbd>Esc</kbd></button>
      </div>
      <div className="ab-scroll" ref={scroller}>
        <article className="ab">{children}</article>
      </div>
    </div>
  );
}

/** The big page title with letters that rise in one by one. */
export function PageTitle({ text }) {
  return (
    <h2 className="ab-name" aria-label={`${text}.`}>
      {text.split(' ').map((word, w, words) => {
        const start = words.slice(0, w).join(' ').length + (w ? 1 : 0);
        return (
          <React.Fragment key={w}>
            {w > 0 && ' '}
            <span className="cm-word" aria-hidden="true">
              {[...word].map((c, k) => <span key={k} className="ab-l" style={{ '--i': start + k }}>{c}</span>)}
              {w === words.length - 1 && <span className="ab-dot">.</span>}
            </span>
          </React.Fragment>
        );
      })}
    </h2>
  );
}

/** A comic-book caption box above a section title, e.g. "Power 03 · Superpowers". */
export function Caption({ n, children }) {
  return <span className="cm-cap"><b>{n}</b>{children}</span>;
}

/** A small comic sound-effect burst that pops in beside a page title (decorative). */
export function Sfx({ word = 'THWIP!' }) {
  return (
    <span className="cm-sfx" aria-hidden="true">
      <svg viewBox="0 0 120 80"><path d="M60 2l9 16 18-10-2 19 20-2-12 15 17 9-19 6 9 17-19-5-4 19-12-15-14 14-3-19-19 4 9-17L0 47l17-9L4 23l20 2-2-19 18 10z" /></svg>
      <i>{word}</i>
    </span>
  );
}
