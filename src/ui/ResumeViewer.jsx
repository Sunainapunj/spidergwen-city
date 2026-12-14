import React, { useEffect, useRef, useState } from 'react';
import { SpiderMark } from './Hero.jsx';

// The resume, previewed first and downloaded from the preview. Opened from the spider icon on the hero page.
export const RESUME = { src: `${import.meta.env?.BASE_URL ?? "/"}resume/Sunaina_Product_Design_Resume.pdf`, file: 'Sunaina_Product_Design_Resume.pdf' };

/** Spider hanging on a thread over a download tray: the icon on the hero's resume button. */
export function SpiderDownloadIcon() {
  return (
    <span className="rs-icon" aria-hidden="true">
      <i className="rs-thread" />
      <SpiderMark className="rs-spider" />
      <svg className="rs-tray" viewBox="0 0 24 8"><path d="M2 1v5h20V1" /></svg>
    </span>
  );
}

export default function ResumeViewer({ onClose }) {
  const closeRef = useRef(null);
  const back = useRef(document.activeElement);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    const prev = back.current;
    return () => { window.removeEventListener('keydown', onKey, true); prev?.focus?.(); };
  }, [onClose]);

  return (
    <div className="rs-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rs-dialog" role="dialog" aria-modal="true" aria-labelledby="rs-title">
        <header className="rs-head">
          <SpiderMark className="rs-mark" />
          <div className="rs-titles">
            <h2 id="rs-title">Resume</h2>
            <span>Product design · PDF</span>
          </div>
          <a className="rs-download" href={RESUME.src} download={RESUME.file}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8M4.5 6.8 8 10.3l3.5-3.5M3 13.5h10" /></svg>
            Download
          </a>
          <button ref={closeRef} className="rs-close" onClick={onClose} aria-label="Close the preview">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
          </button>
        </header>
        <div className="rs-body">
          <object data={`${RESUME.src}#view=FitH&toolbar=0`} type="application/pdf" aria-label="Resume preview">
            {/* browsers that can't show a PDF inline (most phones) */}
            <div className="rs-fallback">
              <SpiderMark className="rs-mark big" />
              <p>This browser can’t preview the PDF here.</p>
              <a className="rs-open" href={RESUME.src} target="_blank" rel="noopener">Open it in a new tab ↗</a>
            </div>
          </object>
        </div>
      </div>
    </div>
  );
}

/** The spider resume button, fixed in the bottom-right corner on every screen; it opens the preview. */
export function ResumeButton({ className = '' }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={`rs-btn rs-fab ${className}`} onClick={() => setOpen(true)} aria-label="Preview and download my resume">
        <SpiderDownloadIcon />
        <span className="rs-tip" aria-hidden="true">Resume</span>
      </button>
      {open && <ResumeViewer onClose={() => setOpen(false)} />}
    </>
  );
}
