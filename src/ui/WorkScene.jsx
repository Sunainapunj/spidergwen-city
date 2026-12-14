import React, { useState } from 'react';
import { SECTIONS, ABOUT_PAGE as A } from '../data/content.js';
import { SpiderMark } from './Hero.jsx';
import { Line } from './AboutScene.jsx';
import PageShell, { PageTitle, Caption, Sfx } from './PageShell.jsx';
import SquaresBg from '../components/ui/noise-dark-blue-gradient-with-squares.tsx';

// Missions accomplished gets its own background: the moving grid with a hover square, in black and Gwen pink.
const MISSION_BG = (
  <SquaresBg
    className="wk-bg"
    background="#07040a"
    spotlight="rgba(255,79,163,0.30)"
    borderColor="rgba(255,79,163,0.3)"
    vignetteColor="#07040a"
    hoverFillColor="rgba(255,79,163,0.10)"
    hoverStrokeColor="rgba(255,79,163,0.55)"
    hoverGlowColor="rgba(255,79,163,0.55)"
    speed={0.4}
  />
);

// The Work page: roles (dates from ABOUT_PAGE.experience, details from SECTIONS.work), research experience and
// courses. Durations are worked out from the real dates; nothing else is computed or invented.

const W = SECTIONS.work;
const group = (h) => W.groups.find((g) => g.heading === h)?.items || [];
const roleItems = [...group('Internship'), ...group('Experience')];
const ROLES = A.experience.map((e) => {
  const w = roleItems.find((it) => it.meta.startsWith(e.title)) || {};
  return { ...e, text: w.text || e.text, bullets: w.bullets || [], kind: group('Internship').includes(w) ? 'Internship' : e.to ? 'Experience' : 'Ongoing' };
});
const RESEARCH = group('Research experience');
const LEARNING = group('Professional development');

const now = new Date();
const TODAY = now.getFullYear() + now.getMonth() / 12;
const Y0 = 2020, Y1 = 2027;
function months(e) {
  const end = e.to || [now.getFullYear(), now.getMonth() + 1];
  return (end[0] - e.from[0]) * 12 + (end[1] - e.from[1]) + 1;
}
function duration(e) {
  const n = months(e), y = Math.floor(n / 12), m = n % 12;
  return [y && `${y} yr${y > 1 ? 's' : ''}`, m && `${m} mo${m > 1 ? 's' : ''}`].filter(Boolean).join(' ');
}
const pct = (v) => `${((v - Y0) / (Y1 - Y0)) * 100}%`;

function Span({ e }) {
  const s = e.from[0] + (e.from[1] - 1) / 12;
  const t = e.to ? e.to[0] + e.to[1] / 12 : TODAY;
  return (
    <div className="wk-span" aria-hidden="true">
      <div className="wk-track">
        {Array.from({ length: Y1 - Y0 + 1 }, (_, i) => <i key={i} style={{ left: pct(Y0 + i) }} />)}
        <b style={{ left: pct(s), width: `calc(${pct(Math.min(t, Y1))} - ${pct(s)})` }} className={e.to ? '' : 'live'} />
        <em style={{ left: pct(TODAY) }} />
      </div>
      <div className="wk-years"><span>{Y0}</span><span>Today</span><span>{Y1}</span></div>
    </div>
  );
}

export default function WorkScene({ onClose, onTravel, closeLabel }) {
  const [open, setOpen] = useState(ROLES[0].title);
  const first = Math.min(...ROLES.map((r) => r.from[0]));
  return (
    <PageShell id="work" label="Work: Missions accomplished" onClose={onClose} onTravel={onTravel} closeLabel={closeLabel} background={MISSION_BG}>
      <header className="ab-intro">
        <div className="ab-kicker"><SpiderMark className="ab-spider" /> Work · Mission log</div>
        <div className="cm-titlerow"><PageTitle text="Missions accomplished" /><Sfx word="POW!" /></div>
        <p className="ab-headline pg-lead">Where I’ve worked, taught and researched, and what each mission taught me.</p>
        <ul className="wk-glance">
          <li className="ab-glow"><b>{ROLES.length}</b><span>missions</span></li>
          <li className="ab-glow"><b>{first}</b><span>working since</span></li>
          <li className="ab-glow"><b>{RESEARCH.length}</b><span>research studies</span></li>
          <li className="ab-glow"><b>{LEARNING.length}</b><span>courses</span></li>
        </ul>
      </header>

      <section className="ab-sec ab-rv" aria-labelledby="wk-roles">
        <div className="ab-sec-head"><Caption n="01">Mission log</Caption><h3 id="wk-roles">Roles</h3></div>
        <p className="ab-hint"><span className="ab-tap" aria-hidden="true" />Open a mission to see what I did there</p>
        <ol className="wk-roles">
          {ROLES.map((r, i) => {
            const on = open === r.title;
            return (
              <li key={r.title} className={`wk-role ab-glow${on ? ' on' : ''}`} style={{ '--i': i }}>
                <button className="wk-head" aria-expanded={on} aria-controls={`wk-r${i}`} onClick={() => setOpen(on ? null : r.title)}>
                  <span className="wk-ico"><Line name="case" /></span>
                  <span className="wk-main">
                    <span className="ab-when">{r.when}{!r.to && <span className="ab-badge">Ongoing</span>}</span>
                    <span className="wk-title">{r.title}</span>
                    <span className="wk-org">{r.org} · {r.kind}</span>
                  </span>
                  <span className="wk-dur"><b>{duration(r)}</b><small>{r.to ? 'in total' : 'so far'}</small></span>
                  <span className="wk-chev" aria-hidden="true" />
                </button>
                <Span e={r} />
                <div className="wk-body" id={`wk-r${i}`} hidden={!on}>
                  <p>{r.text}</p>
                  {r.bullets.length > 0 && (
                    <ul>{r.bullets.map((b, k) => <li key={b} style={{ '--i': k }}><Line name="spark" className="ab-ico sm" />{b}</li>)}</ul>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="ab-sec ab-rv" aria-labelledby="wk-research">
        <div className="ab-sec-head"><Caption n="02">Recon</Caption><h3 id="wk-research">Research experience</h3></div>
        <div className="wk-cards">
          {RESEARCH.map((r, i) => (
            <article key={r.meta} className="wk-card ab-glow">
              <div className="wk-card-top">
                <span className="wk-ico"><Line name={i ? 'journey' : 'pin'} /></span>
                {r.stat && <span className="wk-stat"><b>{r.stat.value}</b>{r.stat.label}</span>}
              </div>
              <h4>{r.meta}</h4>
              <p>{r.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="ab-sec ab-rv" aria-labelledby="wk-learn">
        <div className="ab-sec-head"><Caption n="03">Levelling up</Caption><h3 id="wk-learn">Still learning</h3></div>
        <div className="wk-cards">
          {LEARNING.map((l) => {
            const [title, ...rest] = l.meta.split(' · ');
            return (
              <article key={l.meta} className="wk-card ab-glow">
                <div className="wk-card-top"><span className="wk-ico"><Line name="cap" /></span>{/present/.test(l.meta) && <span className="ab-badge">In progress</span>}</div>
                <h4>{title}</h4>
                <div className="wk-org">{rest.join(' · ')}</div>
                <p>{l.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      <footer className="ab-end">
        <p>See the training behind these missions.</p>
        {onTravel && <button className="ab-cta" onClick={() => onTravel('projects')}>View my training <span aria-hidden="true">→</span></button>}
      </footer>
    </PageShell>
  );
}
