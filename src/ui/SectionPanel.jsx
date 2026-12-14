import React, { useEffect, useRef, useState } from 'react';
import { CONFIG } from '../config.js';
import { SECTIONS, CASE_STUDY_TABS } from '../data/content.js';
import ProjectCard from './ProjectCard.jsx';

const STATUS_CLASS = { DOCUMENTED: 'st doc', PROPOSED: 'st prop', SIMULATED: 'st sim' };

function Status({ s }) { return s ? <span className={STATUS_CLASS[s]}>{s}</span> : null; }

/** One piece of content: text / bullets / images / status, or a dashed placeholder when it is still a TODO. */
function Block({ c, imageTab }) {
  if (!c) return null;
  if (c.todo) {
    return (
      <div className="todo">
        <Status s={c.status} />
        <span>{c.text}</span>
      </div>
    );
  }
  return (
    <div className="block">
      <Status s={c.status} />
      {c.text && <p>{c.text}</p>}
      {c.bullets && <ul>{c.bullets.map((b) => <li key={b}>{b}</li>)}</ul>}
      {c.images && c.images.length > 0 && (
        <div className="shots">{c.images.map((im) => <img key={im.src} src={im.src} alt={im.alt || ''} loading="lazy" />)}</div>
      )}
      {imageTab && c.images && c.images.length === 0 && (
        <div className="todo"><span>TODO: add images for this section in <code>src/data/content.js</code> (<code>images: [{'{'} src, alt {'}'}]</code>)</span></div>
      )}
    </div>
  );
}

function Groups({ groups }) {
  return groups.map((g) => (
    <section key={g.heading} className="group">
      <h3>{g.heading}</h3>
      {g.items.map((it, i) => (
        <div key={i}>
          {it.meta && <div className="meta">{it.meta}</div>}
          <Block c={it} />
        </div>
      ))}
    </section>
  ));
}

function CaseStudy({ project, onBack }) {
  const [tab, setTab] = useState('overview');
  return (
    <div>
      <button className="link-btn" onClick={onBack}>← All projects</button>
      <div className="cs-head">
        <div className="kind">{project.kind}</div>
        <h3>{project.title}</h3>
        <div className="tag">{project.tagline}</div>
        <div className="chips">{project.tags.map((t) => <span key={t} className="chip2">{t}</span>)}</div>
      </div>
      <nav className="tabs" role="tablist" aria-label="Case study sections">
        {CASE_STUDY_TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'tab on' : 'tab'} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>
      <div className="cs-body" role="tabpanel">
        <Block c={project.caseStudy[tab]} imageTab={tab === 'wireframes' || tab === 'finalInterface'} />
        {project.href
          ? <a className="ext" href={project.href} target="_blank" rel="noreferrer">Open full case study →</a>
          : <div className="muted">Full case-study link: TODO (set <code>href</code> in <code>src/data/content.js</code>)</div>}
      </div>
    </div>
  );
}

function Projects({ data }) {
  const [open, setOpen] = useState(null);
  const project = data.items.find((p) => p.id === open);
  if (project) return <CaseStudy project={project} onBack={() => setOpen(null)} />;
  return (
    <>
      <p className="pj-hint">Hover a card, or tap it, to see more of the project. <b>Read case study</b> opens the full case study in a new tab.</p>
      <div className="pj-grid">
        {data.items.map((p) => (p.scenes && p.href
          ? <ProjectCard key={p.id} p={p} />
          : (
            <button key={p.id} className="card" onClick={() => setOpen(p.id)}>
              <div className="kind">{p.kind}</div>
              <h3>{p.title}</h3>
              <div className="tag">{p.tagline}</div>
              <span className="open">Open case study →</span>
            </button>
          )))}
      </div>
    </>
  );
}

function Contact({ data }) {
  const links = data.links.filter((l) => l.href);
  return (
    <div>
      {data.email
        ? <p><a className="ext" href={`mailto:${data.email}`}>{data.email}</a></p>
        : <div className="todo"><span>TODO: add your email in <code>src/data/content.js</code> (<code>contact.email</code>)</span></div>}
      {links.map((l) => <p key={l.href}><a className="ext" href={l.href} target="_blank" rel="noreferrer">{l.label}</a></p>)}
      {data.links.filter((l) => !l.href).map((l) => (
        <div key={l.label} className="todo"><span>TODO: add your {l.label} link in <code>src/data/content.js</code></span></div>
      ))}
      <p className="muted">{data.note}</p>
    </div>
  );
}

export default function SectionPanel({ id, onClose, onTravel, closeLabel = "Return to the city", travelLabel = "Travel to:" }) {
  const data = SECTIONS[id];
  const def = CONFIG.buildings.find((b) => b.id === id);
  const closeRef = useRef(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  return (
    <div className="panel-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="holo" role="dialog" aria-modal="true" aria-label={data.title} style={{ '--accent': def.color }}>
        <div className="holo-scan" aria-hidden="true" />
        <header className="holo-head">
          <div>
            <div className="holo-kicker">{id === 'projects' ? 'PROJECT ARCHIVE' : 'SECTION'}</div>
            <h2>{data.title}</h2>
            <p>{data.subtitle}</p>
          </div>
          <button ref={closeRef} className="holo-close" onClick={onClose}>{closeLabel} <kbd>Esc</kbd></button>
        </header>
        <div className="holo-body">
          {id === 'projects' ? <Projects data={data} /> : id === 'contact' ? <Contact data={data} /> : <Groups groups={data.groups} />}
        </div>
        <footer className="holo-foot">
          <span>{travelLabel}</span>
          {CONFIG.buildings.filter((b) => b.id !== id).map((b) => (
            <button key={b.id} style={{ '--accent': b.color }} onClick={() => onTravel(b.id)}>{b.label}</button>
          ))}
        </footer>
      </div>
    </div>
  );
}
