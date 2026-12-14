import React from 'react';
import { PROFILE } from '../data/content.js';

export default function LoadingScreen({ progress, error }) {
  const pct = Math.round(progress * 100);
  return (
    <div className="loading" role="status" aria-live="polite">
      <div className="loading-card">
        <div className="loading-kicker">{PROFILE.name}</div>
        <h1>Entering the city</h1>
        {error ? (
          <div className="loading-error">
            <strong>Couldn’t start.</strong>
            <p>{error.message}</p>
          </div>
        ) : (
          <>
            <div className="bar"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>
            <p className="loading-pct">{pct < 100 ? `Loading city… ${pct}%` : 'Building the skyline…'}</p>
            <p className="loading-hint">The city model is about 70 MB, so the first load can take a moment.</p>
          </>
        )}
      </div>
    </div>
  );
}
