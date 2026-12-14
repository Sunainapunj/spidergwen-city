import React, { useEffect, useRef, useState } from 'react';
import ReadingMorphCard from '../components/ui/reading-morph-card.tsx';

// One case study as a Reading Morph Card: its title, tagline, summary, real stats and a carousel of images from the
// case study. "Read case study" opens the full case study (public/case-studies/) in a new tab.

// Scenes for the project cards. Wide shots are used as they are; portraits, cut-outs and cards ("contain") are
// placed on a landscape backdrop in the project's own colours, drawn once on a canvas and cached.
const sceneCache = new Map();
const loadImg = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
async function composeScene(sc) {
  if (sc.fit !== 'contain') return sc;
  if (sceneCache.has(sc.src)) return { ...sc, src: sceneCache.get(sc.src) };
  const im = await loadImg(sc.src);
  if (!im) return sc;
  const W = 1200, H = 800, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const bg = g.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.5, W * 0.75);
  bg.addColorStop(0, sc.bg?.[0] || '#2a2433'); bg.addColorStop(1, sc.bg?.[1] || '#0c0b11');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  // the image sits between the card's title band (top) and its stats band (bottom)
  const bw = W * 0.8, bh = H * 0.56, k = Math.min(bw / im.width, bh / im.height), w = im.width * k, h = im.height * k;
  g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 40; g.shadowOffsetY = 18;
  g.drawImage(im, (W - w) / 2, H * 0.21 + (bh - h) / 2, w, h); g.restore();
  const url = cv.toDataURL('image/jpeg', 0.88);
  sceneCache.set(sc.src, url);
  return { ...sc, src: url };
}

export default function ProjectCard({ p, height = '520px' }) {
  const [scenes, setScenes] = useState(null);
  const slot = useRef(null);
  useEffect(() => {
    let live = true;
    // The card measures its own layout when it mounts, so wait for any opening animation around it (a panel's zoom,
    // a page's fade) to finish first. Endless animations are ignored.
    const anims = [];
    for (let el = slot.current?.parentElement; el; el = el.parentElement) {
      for (const a of el.getAnimations?.() || []) if (a.effect?.getTiming?.().iterations !== Infinity) anims.push(a.finished.catch(() => {}));
    }
    const settled = Promise.all(anims);
    Promise.all([Promise.all(p.scenes.map(composeScene)), settled]).then(([s]) => { if (live) setScenes(s.map(({ src, alt }) => ({ src, alt }))); });
    return () => { live = false; };
  }, [p]);
  if (!scenes) return <div className="pj-slot" ref={slot} aria-hidden="true" />;
  return (
    <div className="pj-slot" ref={slot}>
      <ReadingMorphCard
        title={p.title}
        author={p.tagline}
        synopsis={p.summary}
        stats={p.stats}
        scenes={scenes}
        resumeLabel="Read case study ↗"
        onResume={() => window.open(p.href, '_blank', 'noopener')}
        width="100%"
        height={height}
        fontHref={null}
      />
    </div>
  );
}

