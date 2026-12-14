import React, { useEffect, useState } from 'react';
import { PROFILE } from '../data/content.js';
import Decode from './Decode.jsx';

const TITLE = 'MISSION START';
export const MISSION_START_MS = 2700; // how long the card holds the screen; the HUD powers on as it leaves

// The city's opening title card, like a game level intro: two stripes sweep in, the title slams down letter by letter
// with a flash and a shake, the lines decode, then the card wipes away. `cue(name, delaySeconds)` plays its sounds.
export default function MissionStart({ towers, cue, onDone }) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    cue?.('titleWhoosh', 0);
    cue?.('titleHit', 0.5);
    const t1 = setTimeout(() => setOut(true), MISSION_START_MS - 450);
    const t2 = setTimeout(() => onDone?.(), MISSION_START_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`mst${out ? ' out' : ''}`} role="status" aria-label={`Mission start. Swing to ${towers} towers to unlock the work.`}>
      <i className="mst-bar a" aria-hidden="true" />
      <i className="mst-bar b" aria-hidden="true" />
      <i className="mst-flash" aria-hidden="true" />
      <div className="mst-card" aria-hidden="true">
        <Decode className="mst-kicker" text={`${PROFILE.name}'S CITY · LEVEL 01`} delay={300} dur={600} />
        <h2 className="mst-title">
          {Array.from(TITLE, (c, i) => <span key={i} style={{ '--i': i }} className={c === ' ' ? 'sp' : ''}>{c === ' ' ? ' ' : c}</span>)}
        </h2>
        <Decode className="mst-sub" text={`Swing to ${towers} towers to unlock my work`} delay={1000} dur={700} />
      </div>
    </div>
  );
}
