import React, { useState } from 'react';
import { SECTIONS } from '../data/content.js';
import { SpiderMark } from './Hero.jsx';
import PageShell, { PageTitle, Sfx } from './PageShell.jsx';
import ProjectCard from './ProjectCard.jsx';

// The Projects page: one Reading Morph Card per case study, with a filter by kind of work.
const GROUPS = [['all', 'Everything'], ['research', 'UX research'], ['product', 'Product & UI'], ['game', 'Game design']];

export default function ProjectsScene({ onClose, onTravel, closeLabel }) {
  const items = SECTIONS.projects.items.filter((p) => p.href && p.scenes);
  const [g, setG] = useState('all');
  const shown = items.filter((p) => g === 'all' || p.group === g);
  const count = (k) => (k === 'all' ? items.length : items.filter((p) => p.group === k).length);
  return (
    <PageShell id="projects" label="Projects: Training" onClose={onClose} onTravel={onTravel} closeLabel={closeLabel}>
      <header className="ab-intro">
        <div className="ab-kicker"><SpiderMark className="ab-spider" /> Projects · Training</div>
        <div className="cm-titlerow"><PageTitle text="Training" /><Sfx word="THWIP!" /></div>
        <p className="ab-headline pg-lead">Every hero trains. These six case studies are where I sharpened my research, product and game-design skills.</p>
      </header>

      <section className="ab-sec pg-first" aria-label="Training: case studies">
        <div className="ab-toolbar">
          <div className="ab-seg" role="group" aria-label="Show">
            {GROUPS.map(([k, l]) => (
              <button key={k} className={g === k ? 'on' : ''} aria-pressed={g === k} onClick={() => setG(k)}>{l}<span>{count(k)}</span></button>
            ))}
          </div>
          <p className="ab-hint"><span className="ab-tap" aria-hidden="true" />Hover or tap a card to look inside. <b>&nbsp;Read case study&nbsp;</b> opens the full story.</p>
        </div>
        <ul className="pg-grid" key={g}>
          {shown.map((p, i) => (
            <li key={p.id} style={{ '--i': i }}>
              <div className="pg-cardhead"><span className="cm-cap sm"><b>{String(items.indexOf(p) + 1).padStart(2, '0')}</b>Training</span><span>{p.kind}</span></div>
              <ProjectCard p={p} height="540px" />
            </li>
          ))}
        </ul>
      </section>

      <footer className="ab-end">
        <p>Want the full debrief on one of these?</p>
        {onTravel && <button className="ab-cta" onClick={() => onTravel('contact')}>Let’s connect <span aria-hidden="true">→</span></button>}
      </footer>
    </PageShell>
  );
}
