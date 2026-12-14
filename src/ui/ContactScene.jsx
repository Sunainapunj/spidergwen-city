import React, { useEffect, useRef, useState } from 'react';
import NavName from './NavName.jsx';
import { ClosingTiles } from '../components/ui/closing-tiles-sphere.jsx';
import { SECTIONS, CASE_STUDY_TABS } from '../data/content.js';
import { SpiderMark } from './Hero.jsx';

// Colours per project, taken from what each case study says about its own visual system.
const PALETTES = {
  qik: { bg: ['#0b1a4a', '#102a72'], ink: '#ffffff', a: '#2de2ff', b: '#ffd23f', c: '#1e5bff' },
  'antarctic-digital-twin': { bg: ['#05080f', '#0d1a2b'], ink: '#e6f4ff', a: '#9fd8ff', b: '#3fe0d0', c: '#22344d' },
  mtoto: { bg: ['#efe8ff', '#cdbcff'], ink: '#2a1a4a', a: '#7c5cff', b: '#ffb86b', c: '#ffffff' },
  'map-icons': { bg: ['#fff4e6', '#ffd9b3'], ink: '#3b2414', a: '#e2562b', b: '#2f9e6b', c: '#ffffff' },
  'healthy-bites': { bg: ['#e7f6ea', '#b9e4c3'], ink: '#123321', a: '#2f9e5b', b: '#ff8a3d', c: '#ffffff' },
  'twist-and-trail': { bg: ['#063d27', '#0d5a3a'], ink: '#fff6dc', a: '#ffd23f', b: '#ff6b4a', c: '#0a4a30' },
};
const GWEN = { bg: ['#0c0b11', '#1a1220'], ink: '#f5f3f7', a: '#ff4fa3', b: '#3fe0d0', c: '#2a2433' };

/** A cover for one case-study page, drawn on a canvas (used until real screenshots are added in content.js). */
function cover(project, tabId, tabLabel, img) {
  const W = 640, H = 480;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const P = PALETTES[project.id] || GWEN;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, P.bg[0]); bg.addColorStop(1, P.bg[1]);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);

  // a faint web in the top-right corner (the Spider-Gwen thread through every tile)
  g.save(); g.globalAlpha = 0.14; g.strokeStyle = P.ink; g.lineWidth = 1;
  for (let k = 0; k <= 6; k++) { const a = Math.PI / 2 + (k * Math.PI) / 12; g.beginPath(); g.moveTo(W, 0); g.lineTo(W + Math.cos(a) * 360, Math.sin(a) * 360); g.stroke(); }
  for (const r of [70, 140, 215, 290]) {
    g.beginPath();
    for (let k = 0; k <= 6; k++) {
      const a = Math.PI / 2 + (k * Math.PI) / 12, x = W + Math.cos(a) * r, y = Math.sin(a) * r;
      if (!k) g.moveTo(x, y); else { const m = a - Math.PI / 24; g.quadraticCurveTo(W + Math.cos(m) * r * 0.88, Math.sin(m) * r * 0.88, x, y); }
    }
    g.stroke();
  }
  g.restore();

  // a small mock of that page, so the tiles read as work shots
  const box = (x, y, w, h, c, r = 10) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const line = (x, y, w, c, hgt = 8) => box(x, y, w, hgt, c, hgt / 2);
  g.globalAlpha = 1;
  const X = 300, Y = 150;
  if (img) { // the project's real cover image, fitted into the right-hand side
    const bw = 300, bh = 330, k = Math.min(bw / img.width, bh / img.height), w = img.width * k, h = img.height * k;
    g.save(); g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = 24; g.shadowOffsetY = 10;
    g.drawImage(img, W - 30 - bw + (bw - w) / 2, 70 + (bh - h) / 2, w, h); g.restore();
  }
  else if (tabId === 'overview') { box(X, Y, 290, 200, P.c, 16); line(X + 24, Y + 30, 160, P.a, 14); line(X + 24, Y + 60, 220, P.ink + '55'); line(X + 24, Y + 78, 190, P.ink + '55'); box(X + 24, Y + 120, 110, 50, P.b, 25); }
  else if (tabId === 'problem') { g.fillStyle = P.a; g.font = '700 190px Inter, system-ui, sans-serif'; g.fillText('?', X + 90, Y + 190); }
  else if (tabId === 'research') { [[0, 0, P.b], [100, 20, P.a], [200, -10, P.c], [40, 110, P.a], [150, 120, P.b]].forEach(([dx, dy, c], i) => { g.save(); g.translate(X + dx + 40, Y + dy + 40); g.rotate((i % 2 ? 1 : -1) * 0.07); box(-40, -40, 86, 86, c, 6); g.restore(); }); }
  else if (tabId === 'process') { const pts = [[X + 20, Y + 150], [X + 110, Y + 60], [X + 200, Y + 140], [X + 270, Y + 40]]; g.strokeStyle = P.ink + '88'; g.lineWidth = 3; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); pts.forEach(([x, y], i) => { g.fillStyle = i % 2 ? P.a : P.b; g.beginPath(); g.arc(x, y, 18, 0, Math.PI * 2); g.fill(); }); }
  else if (tabId === 'wireframes') { g.strokeStyle = P.ink + 'aa'; g.lineWidth = 2; g.setLineDash([8, 6]); for (const [x, y, w, h] of [[X, Y, 290, 40], [X, Y + 54, 180, 140], [X + 194, Y + 54, 96, 64], [X + 194, Y + 130, 96, 64]]) { g.beginPath(); g.roundRect(x, y, w, h, 6); g.stroke(); } g.setLineDash([]); }
  else if (tabId === 'finalInterface') { box(X, Y - 10, 290, 220, P.c, 14); box(X + 16, Y + 8, 120, 80, P.a, 10); box(X + 150, Y + 8, 124, 80, P.b, 10); line(X + 16, Y + 110, 250, P.ink + '66'); line(X + 16, Y + 130, 200, P.ink + '66'); line(X + 16, Y + 150, 230, P.ink + '66'); }
  else { g.strokeStyle = P.a; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(X + 60, Y + 110); g.lineTo(X + 120, Y + 170); g.lineTo(X + 240, Y + 30); g.stroke(); }

  // type
  g.fillStyle = P.ink;
  g.font = '600 18px Inter, system-ui, sans-serif';
  g.globalAlpha = 0.7; g.fillText(tabLabel.toUpperCase(), 40, 66); g.globalAlpha = 1;
  g.fillStyle = P.a; g.fillRect(40, 80, 34, 3);
  g.fillStyle = P.ink;
  let size = 64; g.font = `400 ${size}px "Bebas Neue", Impact, sans-serif`;
  while (g.measureText(project.title).width > 240 && size > 34) { size -= 2; g.font = `400 ${size}px "Bebas Neue", Impact, sans-serif`; }
  const words = project.title.split(' ');
  if (g.measureText(project.title).width > 240 && words.length > 1) {
    g.fillText(words.slice(0, Math.ceil(words.length / 2)).join(' '), 40, 150);
    g.fillText(words.slice(Math.ceil(words.length / 2)).join(' '), 40, 150 + size * 0.95);
  } else g.fillText(project.title, 40, 150);
  g.font = '500 16px Inter, system-ui, sans-serif'; g.globalAlpha = 0.75;
  g.fillText(project.kind || '', 40, H - 40); g.globalAlpha = 1;
  return cv.toDataURL('image/jpeg', 0.86);
}

const loadImg = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });

/** Tiles: a project with a cover image gets that cover and an overview tile; the others get a drawn tile per page. */
async function buildTiles() {
  const out = [];
  for (const p of SECTIONS.projects.items) {
    if (p.cover) {
      const im = await loadImg(p.cover);
      out.push({ src: cover(p, 'cover', 'Case study', im), title: p.title, tag: `Case study · ${p.kind}` });
      out.push({ src: cover(p, 'overview', 'Overview'), title: p.title, tag: `Overview · ${p.tagline}` });
      continue;
    }
    for (const [tabId, tabLabel] of CASE_STUDY_TABS) {
      const imgs = p.caseStudy?.[tabId]?.images || [];
      if (imgs.length) imgs.forEach((im) => out.push({ src: im.src, title: p.title, tag: `${tabLabel} · ${im.alt || p.kind}` }));
      else out.push({ src: cover(p, tabId, tabLabel), title: p.title, tag: `${tabLabel} · ${p.kind}` });
    }
  }
  out.push({ src: `${import.meta.env?.BASE_URL ?? "/"}hero/gwen-hero.jpg`, title: 'Spider-Gwen City', tag: 'Playable 3D portfolio · this site' });
  return out;
}

const Icon = {
  linkedin: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9.75h4V21H3V9.75Zm6.5 0h3.83v1.54h.06c.53-1 1.84-2.06 3.79-2.06 4.05 0 4.8 2.67 4.8 6.13V21h-4v-4.98c0-1.19-.02-2.72-1.66-2.72-1.66 0-1.92 1.3-1.92 2.63V21h-4V9.75Z" /></svg>
  ),
  mail: (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>
  ),
  phone: (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M6.6 3.5h2.6l1.4 4.2-2 1.4a12 12 0 0 0 6.3 6.3l1.4-2 4.2 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z" /></svg>
  ),
};

/** The Contact section: "Let's connect" over a turning sphere of project tiles. */
export default function ContactScene({ onClose, closeLabel = 'Back', onTravel }) {
  const c = SECTIONS.contact;
  const [tiles, setTiles] = useState([]);
  useEffect(() => { // draw the covers once the display font is in, so their titles use it
    let live = true;
    const fonts = document.fonts ? Promise.race([document.fonts.load('64px "Bebas Neue"'), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve();
    fonts.catch(() => {}).then(buildTiles).then((t) => { if (live) setTiles(t); });
    return () => { live = false; };
  }, []);
  const closeRef = useRef(null);
  useEffect(() => { closeRef.current?.focus(); }, []);

  const links = [
    { label: 'LinkedIn', sub: c.linkedin.handle, href: c.linkedin.href, icon: Icon.linkedin, external: true },
    { label: 'Email', sub: c.email, href: `mailto:${c.email}`, icon: Icon.mail },
    { label: 'Phone', sub: c.phone, href: `tel:${c.phone}`, icon: Icon.phone },
  ];

  return (
    <div className="contact-scene" role="dialog" aria-modal="true" aria-label="Contact">
      <ClosingTiles
        kicker={<><SpiderMark className="ct-spider" /> Contact</>}
        title="Let’s connect"
        text="Say hello, or drag the wall to browse the projects and case studies."
        links={links}
        tiles={tiles}
        background="#07070b"
        height="100%"
        rows={10}
      >
        <div className="ct-top">
          {onTravel && (
            <nav className="ct-travel" aria-label="Other sections">
              {['about', 'projects', 'work'].map((id) => (
                <button key={id} onClick={() => onTravel(id)}><NavName id={id} /></button>
              ))}
            </nav>
          )}
          <button ref={closeRef} className="ct-close" onClick={onClose}>{closeLabel} <kbd>Esc</kbd></button>
        </div>
      </ClosingTiles>
    </div>
  );
}
