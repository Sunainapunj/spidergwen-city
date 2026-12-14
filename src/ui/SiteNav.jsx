import React, { useEffect, useState } from 'react';
import { PROFILE } from '../data/content.js';
import { SpiderMark } from './Hero.jsx';
import NavName from './NavName.jsx';

const LINKS = ['about', 'projects', 'work', 'contact'];

// The one navigation bar, fixed to the top of every screen (hero, section pages, city). On the hero the left side is
// the SUNAINA mark (replays the intro); everywhere else it is a Back button.
export default function SiteNav({ home, active, onOpen, onBack, onBrand, hidden }) {
  const [menu, setMenu] = useState(false);
  useEffect(() => { setMenu(false); }, [home, active]);
  return (
    <nav className={`sw-nav site-nav${home ? ' is-home' : ''}${menu ? ' open' : ''}${hidden ? ' is-hidden' : ''}`} aria-label="Portfolio" aria-hidden={hidden || undefined}>
      {home ? (
        <a className="sw-brand" href="#intro" onClick={(e) => { e.preventDefault(); onBrand?.(); }} aria-label={`${PROFILE.name}: replay the intro`} title="Replay the intro">
          <SpiderMark className="sw-spider" />
          <span className="sw-name">{PROFILE.name}<em>.</em></span>
        </a>
      ) : (
        <button className="sw-back" onClick={onBack} aria-label="Back">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" /></svg>
          <span>Back</span>
        </button>
      )}
      <button className="sw-burger" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu((m) => !m)}>
        <SpiderMark className="sw-burger-icon" />
      </button>
      <ul className="sw-links">
        {LINKS.map((id, i) => (
          <li key={id}>
            <button onClick={() => { setMenu(false); onOpen?.(id); }} aria-current={active === id ? 'page' : undefined}>
              <span className="sw-thread" aria-hidden="true"><SpiderMark className="sw-drop" /></span>
              <b>0{i + 1}</b><NavName id={id} />
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
