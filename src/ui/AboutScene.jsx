import React, { useEffect, useRef, useState } from 'react';
import NavName from './NavName.jsx';
import { ABOUT_PAGE as A, SECTIONS } from '../data/content.js';
import { SpiderMark } from './Hero.jsx';
import { Caption, Sfx } from './PageShell.jsx';
import LandscapeBg from '../components/ui/landscape-bg.jsx';

// The About me page: a full-screen editorial scene (like Contact), opened from the hero nav or the ABOUT ME tower.
// Every fact comes from ABOUT_PAGE in src/data/content.js. The timeline is drawn from the real dates; durations are
// worked out from those dates. Nothing here is a made-up rating or metric.

/* ------------------------------------------------------------------ icons */

// Tool marks: vector equivalents of each product's icon, always shown with the product name next to them.
const TOOL_ICON = {
  figma: (
    <svg viewBox="0 0 38 57" aria-hidden="true">
      <path fill="#1ABCFE" d="M19 28.5a9.5 9.5 0 1 1 19 0 9.5 9.5 0 0 1-19 0z" />
      <path fill="#0ACF83" d="M0 47.5A9.5 9.5 0 0 1 9.5 38H19v9.5a9.5 9.5 0 1 1-19 0z" />
      <path fill="#FF7262" d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19H19z" />
      <path fill="#F24E1E" d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5z" />
      <path fill="#A259FF" d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5z" />
    </svg>
  ),
  figjam: (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="12" fill="#1e1e1e" />
      <path d="M12 12h20l4 4v20H12z" fill="#FFC943" />
      <path d="M32 12v4h4z" fill="#E5A82E" />
      <circle cx="33" cy="33" r="7" fill="#9747FF" />
      <path d="M17 20h12M17 25h9" stroke="#1e1e1e" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  miro: (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <rect width="48" height="48" rx="12" fill="#FFD02F" />
      <path d="M31.5 11h-5l4.2 7.4L21.5 11h-5l4.2 9.4L11.5 11h-5l5 13.5-5 12.5h5l9.2-15.4L16.5 37h5l9.2-17-4.2 17h5l5-26z" fill="#050038" />
    </svg>
  ),
  forms: (
    <svg viewBox="0 0 40 52" aria-hidden="true">
      <path d="M4 0h24l12 12v36a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4z" fill="#7248B9" />
      <path d="M28 0v8a4 4 0 0 0 4 4h8z" fill="#B39DDB" />
      {[22, 30, 38].map((y) => (
        <g key={y} fill="#fff">
          <circle cx="11" cy={y} r="2" />
          <rect x="16" y={y - 1.5} width="15" height="3" rx="1.5" />
        </g>
      ))}
    </svg>
  ),
};

// Line icons for artifacts and skill groups (stroke = currentColor).
const LINE = {
  flow: <><rect x="3" y="4" width="7" height="5" rx="1.5" /><rect x="14" y="15" width="7" height="5" rx="1.5" /><path d="M6.5 9v4.5a2 2 0 0 0 2 2H14" /></>,
  journey: <><path d="M3 17c3-8 6 2 9-5s6-4 9-8" /><circle cx="3" cy="17" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="21" cy="4" r="1.6" /></>,
  persona: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c1.2-3.8 4-5.5 7-5.5s5.8 1.7 7 5.5" /></>,
  wire: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M8 9v11M11 13h7M11 16h5" /></>,
  proto: <><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10 18.5h4M10.5 9.5l4 2.5-4 2.5z" /></>,
  product: <><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></>,
  research: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5.5 5.5" /></>,
  deliver: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="8" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /><path d="M17 14v6M14 17h6" /></>,
  people: <><circle cx="8" cy="9" r="3" /><circle cx="16.5" cy="9.5" r="2.5" /><path d="M2.5 19c.8-3.2 3-4.8 5.5-4.8s4.7 1.6 5.5 4.8M14 14.6c2.6-.4 5 .9 6 4.4" /></>,
  pin: <><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.8 3.8 5.8 3.8 9s-1.2 6.2-3.8 9c-2.6-2.8-3.8-5.8-3.8-9S9.4 5.8 12 3z" /></>,
  spark: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" /></>,
  cap: <><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c3.5 2.5 8.5 2.5 12 0v-5M22 9v5" /></>,
  case: <><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 12.5h18" /></>,
};
export const Line = ({ name, className = 'ab-ico' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{LINE[name]}</svg>
);


// Principle illustrations, one per card (animated on hover by CSS).
const PRINCIPLE_ART = [
  // listen: speech waves
  <svg key="0" viewBox="0 0 64 64" className="ab-pr-art" aria-hidden="true"><circle cx="22" cy="32" r="8" /><path className="w1" d="M36 22a14 14 0 0 1 0 20" /><path className="w2" d="M43 15a24 24 0 0 1 0 34" /><path className="w3" d="M50 8a34 34 0 0 1 0 48" /></svg>,
  // define: target
  <svg key="1" viewBox="0 0 64 64" className="ab-pr-art" aria-hidden="true"><circle cx="32" cy="32" r="22" /><circle cx="32" cy="32" r="13" /><circle className="dot" cx="32" cy="32" r="4" /><path className="arrow" d="M52 12 34 30M52 12h-8M52 12v8" /></svg>,
  // accessible: person in a circle
  <svg key="2" viewBox="0 0 64 64" className="ab-pr-art" aria-hidden="true"><circle cx="32" cy="32" r="24" /><g className="fig"><circle cx="32" cy="20" r="3.5" /><path d="M20 27h24M32 27v10l-7 11M32 37l7 11" /></g></svg>,
  // guide: compass
  <svg key="3" viewBox="0 0 64 64" className="ab-pr-art" aria-hidden="true"><circle cx="32" cy="32" r="24" /><path className="needle" d="M32 14l6 18-6 18-6-18z" /><circle cx="32" cy="32" r="2.5" /></svg>,
];

/* ------------------------------------------------------------------ helpers */

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Length of a month-dated entry, worked out from its own dates ("1 yr 2 mos"). Year-only entries return null. */
function duration(e) {
  if (!e.from[1]) return null;
  const now = new Date();
  const end = e.to ? e.to : [now.getFullYear(), now.getMonth() + 1];
  const n = (end[0] - e.from[0]) * 12 + (end[1] - e.from[1]) + 1;
  const y = Math.floor(n / 12), m = n % 12;
  return [y && `${y} yr${y > 1 ? 's' : ''}`, m && `${m} mo${m > 1 ? 's' : ''}`].filter(Boolean).join(' ') + (e.to ? '' : ' so far');
}

const ENTRIES = [
  ...A.experience.map((e) => ({ ...e, type: 'work', key: `w-${e.title}` })),
  ...A.education.map((e) => ({ ...e, type: 'edu', key: `e-${e.title}` })),
];
const short = (t) => t.replace('Freelance Accounting & Financial Documentation', 'Freelance accounting').replace('Diploma in Computer Applications', 'Diploma, Computer Apps').replace('B.Sc. Information Technology', 'B.Sc. IT');

/* ------------------------------------------------------------------ 01 · My path so far */

// Timeline chart: one bar per role or degree, placed by its real dates. Entries given only as years (the degrees) are
// drawn from mid-year to mid-year, the usual academic cycle; ongoing entries run to today; the part still ahead is dashed.
// Every bar is a button: choosing one shows its details in the card beside the chart.
function Timeline({ sel, setSel, filter }) {
  const Y0 = 2020, Y1 = 2028;
  const now = new Date();
  const today = now.getFullYear() + now.getMonth() / 12 + now.getDate() / 365;
  const at = (d, end) => (d ? d[0] + (d[1] ? (d[1] - (end ? 0 : 1)) / 12 : 0.5) : today);
  const L = 250, R = 990, rowH = 48, top = 40;
  const x = (v) => L + ((v - Y0) / (Y1 - Y0)) * (R - L);
  const H = top + ENTRIES.length * rowH + 14;
  return (
    <svg viewBox={`0 0 1000 ${H}`} className="ab-gsvg" role="group" aria-label="Timeline of experience and education. Choose an entry to see its details.">
      {Array.from({ length: Y1 - Y0 + 1 }, (_, i) => Y0 + i).map((yr) => (
        <g key={yr}>
          <line x1={x(yr)} x2={x(yr)} y1={top - 8} y2={H - 10} className="ab-g-grid" />
          {yr < Y1 && <text x={x(yr + 0.5)} y={top - 16} className="ab-g-year">{yr}</text>}
        </g>
      ))}
      <line x1={x(today)} x2={x(today)} y1={top - 8} y2={H - 10} className="ab-g-now" />
      <circle cx={x(today)} cy={top - 8} r="4" className="ab-g-nowdot" />
      <text x={x(today)} y={H + 2} className="ab-g-nowt">Today</text>
      {ENTRIES.map((r, i) => {
        const y = top + i * rowH;
        const s = at(r.from, false), e = r.to ? at(r.to, true) : today;
        const done = Math.min(e, today);
        const off = filter !== 'all' && filter !== r.type;
        const pick = () => setSel(r.key);
        return (
          <g key={r.key} className={`ab-g-row ${r.type}${sel === r.key ? ' on' : ''}${off ? ' off' : ''}`} style={{ '--i': i }}
            role="button" tabIndex={off ? -1 : 0} aria-pressed={sel === r.key} aria-label={`${r.title}, ${r.org}, ${r.when}`}
            onClick={pick} onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } }}>
            {i === A.experience.length && <line x1="0" x2={R} y1={y - 2} y2={y - 2} className="ab-g-sep" />}
            <rect x="-6" y={y + 1} width={R + 12} height={rowH - 4} rx="10" className="ab-g-hit" />
            <text x="10" y={y + 28} className="ab-g-label">{short(r.title)}</text>
            <rect x={x(s)} y={y + 10} width={Math.max(4, x(done) - x(s))} height={rowH - 22} rx={(rowH - 22) / 2} className="ab-g-bar" />
            {e > today && <rect x={x(today)} y={y + 10} width={x(e) - x(today)} height={rowH - 22} rx={(rowH - 22) / 2} className="ab-g-plan" />}
          </g>
        );
      })}
    </svg>
  );
}

function PathSection() {
  const [filter, setFilter] = useState('all');
  const [sel, setSel] = useState(ENTRIES[0].key);
  const cur = ENTRIES.find((e) => e.key === sel);
  const setF = (f) => { setFilter(f); if (f !== 'all' && cur.type !== f) setSel(ENTRIES.find((e) => e.type === f).key); };
  const counts = { all: ENTRIES.length, work: A.experience.length, edu: A.education.length };
  const dur = duration(cur);
  return (
    <>
      <div className="ab-toolbar">
        <div className="ab-seg" role="group" aria-label="Show">
          {[['all', 'Everything'], ['work', 'Work'], ['edu', 'Education']].map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setF(k)}>
              {k !== 'all' && <i className={k} />}{l}<span>{counts[k]}</span>
            </button>
          ))}
        </div>
        <p className="ab-hint"><span className="ab-tap" aria-hidden="true" />Choose an entry to see what I did there</p>
      </div>
      <div className="ab-pathgrid">
        <figure className="ab-gantt ab-glow">
          <Timeline sel={sel} setSel={setSel} filter={filter} />
          <figcaption className="ab-legend">
            <span><i className="work" />Work</span><span><i className="edu" />Education</span><span><i className="plan" />Still ahead</span>
            <span className="ab-dim">Degrees are listed by year, so their bars run mid-year to mid-year.</span>
          </figcaption>
          {/* on small screens the chart is replaced by this list of the same entries */}
          <ul className="ab-entries">
            {ENTRIES.filter((e) => filter === 'all' || e.type === filter).map((e) => (
              <li key={e.key}><button className={`${e.type}${sel === e.key ? ' on' : ''}`} aria-pressed={sel === e.key} onClick={() => setSel(e.key)}>
                <i /> <b>{short(e.title)}</b><span>{e.when}</span>
              </button></li>
            ))}
          </ul>
        </figure>
        <article className={`ab-detail ab-glow ${cur.type}`} aria-live="polite" key={cur.key}>
          <div className="ab-detail-top">
            <span className="ab-chip"><Line name={cur.type === 'work' ? 'case' : 'cap'} className="ab-ico sm" />{cur.type === 'work' ? 'Work' : 'Education'}</span>
            {cur.status && <span className="ab-badge">{cur.status}</span>}
          </div>
          <div className="ab-when">{cur.when}</div>
          <h4 className="ab-detail-t">{cur.title}</h4>
          <div className="ab-detail-org">{cur.org}</div>
          {cur.text && <p>{cur.text}</p>}
          <dl className="ab-facts">
            {dur && <div><dt>Time there</dt><dd>{dur}</dd></div>}
            {cur.from[1] && <div><dt>Started</dt><dd>{MONTHS[cur.from[1] - 1]} {cur.from[0]}</dd></div>}
            {cur.note && <div><dt>Result</dt><dd>{cur.note}</dd></div>}
            {!cur.to && <div><dt>Status</dt><dd>Ongoing</dd></div>}
          </dl>
          <div className="ab-stepper">
            {(() => {
              const list = ENTRIES.filter((e) => filter === 'all' || e.type === filter);
              const i = list.findIndex((e) => e.key === cur.key);
              return (
                <>
                  <button aria-label="Previous entry" disabled={i <= 0} onClick={() => setSel(list[i - 1].key)}>←</button>
                  <span>{i + 1} of {list.length}</span>
                  <button aria-label="Next entry" disabled={i >= list.length - 1} onClick={() => setSel(list[i + 1].key)}>→</button>
                </>
              );
            })()}
          </div>
        </article>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ 02 · How I design */

// The process as a loop: four stations on a ring, a marker that moves to the active one, and the details beside it.
// It plays through on its own until the visitor picks a step (or always stays still with reduced motion).
function ProcessLoop() {
  const n = A.process.length;
  const [step, setStep] = useState(0);
  const [auto, setAuto] = useState(() => !reduced());
  const [tick, setTick] = useState(0);
  const box = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = box.current; if (!el || !('IntersectionObserver' in window)) { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.35 });
    io.observe(el); return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!auto || !seen) return undefined;
    const t = setTimeout(() => { setStep((s) => (s + 1) % n); setTick((k) => k + 1); }, 4200);
    return () => clearTimeout(t);
  }, [auto, seen, step, n, tick]);
  const pick = (i) => { setAuto(false); setStep(i); };
  const p = A.process[step];
  const R = 112, C = 150;
  const pos = (i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return [C + Math.cos(a) * R, C + Math.sin(a) * R]; };
  return (
    <div className="ab-loop" ref={box}>
      <div className="ab-loop-ring">
        <svg viewBox="0 0 300 300" aria-hidden="true">
          <circle cx={C} cy={C} r={R} className="ab-ring" />
          <circle cx={C} cy={C} r={R} className="ab-ring-flow" />
          <g className="ab-ring-mark" style={{ transform: `rotate(${(step / n) * 360}deg)` }}>
            <circle cx={C} cy={C - R} r="30" />
          </g>
          <text x={C} y={C - 6} className="ab-ring-n">{String(step + 1).padStart(2, '0')}</text>
          <text x={C} y={C + 20} className="ab-ring-s">of {String(n).padStart(2, '0')} · repeats</text>
        </svg>
        <ol className="ab-loop-steps">
          {A.process.map((s, i) => {
            const [x, y] = pos(i);
            return (
              <li key={s.name} style={{ left: `${(x / 300) * 100}%`, top: `${(y / 300) * 100}%` }}>
                <button className={i === step ? 'on' : ''} aria-pressed={i === step} onClick={() => pick(i)}>
                  <span className="ab-dotn">{i + 1}</span><span className="ab-dotl">{s.name}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="ab-loop-detail" aria-live="polite">
        <div className="ab-loop-kicker">Step {step + 1} of {n}</div>
        <h4 key={p.name} className="ab-pop">{p.name}</h4>
        <p key={`${p.name}-t`} className="ab-pop">{p.text}</p>
        <div className="ab-loop-m">
          <span className="ab-dim">Methods I use here</span>
          <ul key={`${p.name}-m`}>{p.methods.map((m, i) => <li key={m} style={{ '--i': i }}>{m}</li>)}</ul>
        </div>
        <div className="ab-loop-ctl">
          <button onClick={() => pick((step + n - 1) % n)} aria-label="Previous step">←</button>
          <button onClick={() => pick((step + 1) % n)} aria-label="Next step">→</button>
          <button className="ab-play" onClick={() => setAuto((a) => !a)} aria-pressed={auto}>
            {auto ? <><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 2h2v8H3zM7 2h2v8H7z" /></svg>Pause tour</> : <><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 2l7 4-7 4z" /></svg>Play tour</>}
          </button>
          {auto && seen && <span className="ab-progress" key={`${step}-${tick}`} aria-hidden="true" />}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ 03 · What I work on */

function Skills() {
  const [g, setG] = useState(0);
  const icons = ['product', 'research', 'deliver', 'people'];
  const tabs = useRef([]);
  const key = (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return; const n = (g + d + A.skills.length) % A.skills.length; setG(n); tabs.current[n]?.focus();
  };
  const cur = A.skills[g];
  return (
    <div className="ab-skillbox">
      <div className="ab-skilltabs" role="tablist" aria-label="Skill groups" onKeyDown={key}>
        {A.skills.map((s, i) => (
          <button key={s.group} ref={(el) => { tabs.current[i] = el; }} role="tab" id={`ab-st-${i}`} aria-controls="ab-sp" aria-selected={g === i} tabIndex={g === i ? 0 : -1} className={g === i ? 'on' : ''} onClick={() => setG(i)}>
            <Line name={icons[i]} /><span>{s.group}</span><em>{s.items.length}</em>
          </button>
        ))}
      </div>
      <div className="ab-skillpanel ab-glow" role="tabpanel" id="ab-sp" aria-labelledby={`ab-st-${g}`}>
        <div className="ab-skillart" aria-hidden="true"><Line name={icons[g]} className="ab-ico big" /></div>
        <div>
          <h4>{cur.group}</h4>
          <ul key={cur.group}>{cur.items.map((s, i) => <li key={s} style={{ '--i': i }}>{s}</li>)}</ul>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ page */

function useReveal(root) {
  useEffect(() => {
    const el = root.current;
    if (!el || !('IntersectionObserver' in window)) return undefined;
    const items = el.querySelectorAll('.ab-rv');
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { root: el, threshold: 0.08 });
    items.forEach((i) => io.observe(i));
    return () => io.disconnect();
  }, [root]);
}

const SECS = [['ab-path', 'Origin story'], ['ab-philo', 'Spider-sense'], ['ab-skills', 'Superpowers'], ['ab-tools', 'Web-shooters'], ['ab-more', 'Beyond the mask']];

export default function AboutScene({ onClose, onTravel, closeLabel = 'Back' }) {
  const scroller = useRef(null);
  const closeRef = useRef(null);
  const bar = useRef(null);
  const [active, setActive] = useState('');
  useEffect(() => { closeRef.current?.focus(); }, []);
  useReveal(scroller);

  // reading progress, which section is in view, and the soft spotlight that follows the pointer over cards
  useEffect(() => {
    const el = scroller.current; if (!el) return undefined;
    const onScroll = () => {
      const max = el.scrollHeight - el.clientHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? el.scrollTop / max : 0})`;
      let cur = '';
      for (const [id] of SECS) { const s = document.getElementById(id)?.closest('section'); if (s && s.offsetTop - el.clientHeight * 0.45 <= el.scrollTop) cur = id; }
      setActive(cur);
    };
    const onMove = (e) => {
      const card = e.target.closest?.('.ab-glow'); if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - r.left}px`); card.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    onScroll();
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('pointermove', onMove, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); el.removeEventListener('pointermove', onMove); };
  }, []);
  const go = (id) => {
    const sec = document.getElementById(id)?.closest('section');
    if (sec) scroller.current.scrollTo({ top: sec.offsetTop - 70, behavior: reduced() ? 'auto' : 'smooth' });
  };

  return (
    <div className="about-scene" role="dialog" aria-modal="true" aria-label="About me">
      <LandscapeBg className="ab-land" />
      <div className="ab-progressbar" aria-hidden="true"><i ref={bar} /></div>
      <div className="ab-top">
        {onTravel && (
          <nav className="ct-travel" aria-label="Other sections">
            {['projects', 'work', 'contact'].map((id) => <button key={id} onClick={() => onTravel(id)}><NavName id={id} /></button>)}
          </nav>
        )}
        <button ref={closeRef} className="ct-close" onClick={onClose}>{closeLabel} <kbd>Esc</kbd></button>
      </div>

      <nav className="ab-rail" aria-label="On this page">
        {SECS.map(([id, label], i) => (
          <button key={id} className={active === id ? 'on' : ''} aria-current={active === id ? 'true' : undefined} onClick={() => go(id)}>
            <span>{label}</span><i>{String(i + 1).padStart(2, '0')}</i>
          </button>
        ))}
      </nav>

      <div className="ab-scroll" ref={scroller}>
        <article className="ab">
          {/* ---- intro */}
          <header className="ab-intro">
            <div className="ab-kicker"><SpiderMark className="ab-spider" /> About me · Hero file</div>
            <div className="cm-titlerow">
              <h2 className="ab-name" aria-label={`${A.name}.`}>
                {[...A.name].map((c, i) => <span key={i} className="ab-l" style={{ '--i': i }} aria-hidden="true">{c}</span>)}
                <span className="ab-dot" aria-hidden="true">.</span>
              </h2>
              <Sfx word="HI!" />
            </div>
            <p className="ab-headline">{A.headline}</p>
            <div className="ab-intro-grid">
              <div className="ab-prose">{A.intro.map((p) => <p key={p.slice(0, 20)}>{p}</p>)}</div>
              <aside className="ab-glance" aria-label="At a glance">
                <dl>
                  <div><dt><Line name="pin" className="ab-ico sm" /> Based in</dt><dd>{A.location}</dd></div>
                  <div><dt><Line name="cap" className="ab-ico sm" /> Studying</dt><dd>M.Sc. UI/UX, Lovely Professional University</dd></div>
                  <div><dt><Line name="spark" className="ab-ico sm" /> Focus</dt><dd>Accessible UX research, interaction design and human–AI interaction</dd></div>
                  <div><dt><Line name="globe" className="ab-ico sm" /> Languages</dt><dd>{A.languages.map((l) => l.name).join(' · ')}</dd></div>
                </dl>
              </aside>
            </div>
            <button className="ab-scrollcue" onClick={() => go('ab-path')}>
              <span className="ab-mouse" aria-hidden="true"><i /></span> Start with my origin story
            </button>
          </header>

          {/* ---- 01 path */}
          <section className="ab-sec ab-rv" aria-labelledby="ab-path">
            <div className="ab-sec-head"><Caption n="Power 01">Origin story</Caption><h3 id="ab-path">My path so far</h3></div>
            <p className="cm-say">Every hero starts somewhere. This is where I did: the jobs and degrees that made me a designer.</p>
            <PathSection />
          </section>

          {/* ---- 02 philosophy + process */}
          <section className="ab-sec ab-rv" aria-labelledby="ab-philo">
            <div className="ab-sec-head"><Caption n="Power 02">Spider-sense</Caption><h3 id="ab-philo">How I design</h3></div>
            <p className="cm-say">My spider-sense is listening: I pick up what people need before I design anything.</p>
            <ol className="ab-principles">
              {A.philosophy.map((p, i) => (
                <li key={p.title} className="ab-glow" style={{ '--i': i }} tabIndex={0}>
                  {PRINCIPLE_ART[i]}
                  <h4>{p.title}</h4><p>{p.text}</p>
                </li>
              ))}
            </ol>
            <h4 className="ab-subhead">My process, step by step <span className="ab-dim">· choose a step, or let it play</span></h4>
            <ProcessLoop />
          </section>

          {/* ---- 03 skills */}
          <section className="ab-sec ab-rv" aria-labelledby="ab-skills">
            <div className="ab-sec-head"><Caption n="Power 03">Superpowers</Caption><h3 id="ab-skills">What I work on</h3></div>
            <p className="cm-say">The skills I bring to every mission, in four groups.</p>
            <p className="ab-hint"><span className="ab-tap" aria-hidden="true" />Pick a group to see the skills in it</p>
            <Skills />
          </section>

          {/* ---- 04 toolkit */}
          <section className="ab-sec ab-rv" aria-labelledby="ab-tools">
            <div className="ab-sec-head"><Caption n="Power 04">Web-shooters</Caption><h3 id="ab-tools">Toolkit</h3></div>
            <p className="cm-say">The gear I swing with, and what I make with it.</p>
            <ul className="ab-tools">
              {A.tools.map((t, i) => (
                <li key={t.id} className="ab-tool" style={{ '--i': i }} tabIndex={0}>
                  <span className="ab-tool-ico">{TOOL_ICON[t.id]}</span>
                  <span><b>{t.name}</b><small>{t.use}</small></span>
                </li>
              ))}
            </ul>
            <div className="ab-artifacts">
              <h4>What I make with them</h4>
              <ul>{A.artifacts.map((a, i) => <li key={a.id} style={{ '--i': i }}><Line name={a.id} /> {a.name}</li>)}</ul>
            </div>
          </section>

          {/* ---- 05 beyond */}
          <section className="ab-sec ab-rv" aria-labelledby="ab-more">
            <div className="ab-sec-head"><Caption n="Power 05">Beyond the mask</Caption><h3 id="ab-more">Also</h3></div>
            <p className="cm-say">What drives me when the suit comes off.</p>
            <div className="ab-more">
              <div className="ab-glow">
                <h4><Line name="research" /> Research interests</h4>
                <ul className="ab-bul">{A.interests.map((i) => <li key={i}>{i}</li>)}</ul>
              </div>
              <div className="ab-glow">
                <h4><Line name="globe" /> Languages</h4>
                <ul className="ab-langs">{A.languages.map((l) => <li key={l.name}><b>{l.name}</b><span>{l.level}</span></li>)}</ul>
              </div>
              <div className="ab-glow">
                <h4><Line name="spark" /> Still learning</h4>
                <ul className="ab-bul">{A.learning.map((l) => <li key={l.title}><b>{l.title}</b>, {l.org}{l.when && <span className="ab-dim"> · {l.when}</span>}</li>)}</ul>
              </div>
            </div>
          </section>

          <footer className="ab-end">
            <p>Want to talk about research, accessibility or human–AI interaction?</p>
            {onTravel && <button className="ab-cta" onClick={() => onTravel('contact')}>Let’s connect <span aria-hidden="true">→</span></button>}
          </footer>
        </article>
      </div>
    </div>
  );
}
