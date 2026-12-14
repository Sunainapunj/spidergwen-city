import React from 'react';

// Menu names in the Spider-Gwen theme. Each menu button shows the themed name and flips to the plain name on hover
// or keyboard focus, so visitors always know what's behind it.
export const NAV_NAMES = {
  about: { hero: 'SUPERPOWERS', plain: 'ABOUT ME' },
  projects: { hero: 'TRAINING', plain: 'PROJECTS' },
  work: { hero: 'MISSIONS ACCOMPLISHED', plain: 'WORK' },
  contact: { hero: 'CALL FOR BACKUP', plain: 'CONTACT' },
};

export default function NavName({ id }) {
  const n = NAV_NAMES[id];
  if (!n) return null;
  return (
    <span className="nn">
      <span className="nn-sr">{n.plain} ({n.hero.toLowerCase()})</span>
      <span className="nn-hero" aria-hidden="true">{n.hero}</span>
      <span className="nn-plain" aria-hidden="true">{n.plain}</span>
    </span>
  );
}
