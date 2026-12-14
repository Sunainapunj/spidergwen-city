import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Game } from './game/Game.js';
import LoadingScreen from './ui/LoadingScreen.jsx';
import IntroOverlay from './ui/IntroOverlay.jsx';
import Hud from './ui/Hud.jsx';
import SectionPanel from './ui/SectionPanel.jsx';
import TouchControls from './ui/TouchControls.jsx';
import IntroVideo from './ui/IntroVideo.jsx';
import Hero from './ui/Hero.jsx';
import ContactScene from './ui/ContactScene.jsx';
import AboutScene from './ui/AboutScene.jsx';
import ProjectsScene from './ui/ProjectsScene.jsx';
import WorkScene from './ui/WorkScene.jsx';
import { ResumeButton } from './ui/ResumeViewer.jsx';
import SiteNav from './ui/SiteNav.jsx';
import MissionStart, { MISSION_START_MS } from './ui/MissionStart.jsx';

// Sections shown as their own full-screen pages; anything else would fall back to the side panel.
const FULL_PAGES = ['about', 'projects', 'work', 'contact'];

// ?skipintro jumps straight to the hero page (handy while editing)
const FIRST_STAGE = new URLSearchParams(window.location.search).has('skipintro') ? 'hero' : 'video';

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export default function App() {
  const mountRef = useRef(null);
  const gameRef = useRef(null);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [hud, setHud] = useState(null);
  const [info, setInfo] = useState(null);
  const [section, setSection] = useState(null);
  const [stage, setStage] = useState(FIRST_STAGE); // 'video' -> 'hero' -> 'city'
  const [heroExit, setHeroExit] = useState(false); // the hero stays mounted while its slime recedes over the city
  const [heroPhase, setHeroPhase] = useState('idle'); // the hero's slime transition hides the nav bar
  const [titleDone, setTitleDone] = useState(false); // the game-style title card plays once each time the city opens

  const closePanel = useCallback(() => {
    setSection(null);
    gameRef.current?.closePanel();
  }, []);

  useEffect(() => {
    if (!webglAvailable()) {
      setError(new Error('WebGL is not available in this browser, so the 3D city cannot run.'));
      return undefined;
    }
    const game = new Game(mountRef.current, {
      onProgress: setProgress,
      onReady: (i) => { setInfo(i); setReady(true); },
      onError: setError,
      onHud: setHud,
      onArrive: setSection,
    });
    gameRef.current = game;
    game.start();
    return () => { game.dispose(); gameRef.current = null; };
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.code === 'Escape' && section) { if (stage === 'hero') setSection(null); else closePanel(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [section, closePanel, stage]);

  const game = () => gameRef.current;
  const city = stage === 'city';
  const intro = city && ready && hud && hud.mode === 'intro';
  const playing = !!(city && ready && hud && !intro);
  useEffect(() => { if (!city) setTitleDone(false); }, [city]);
  const opening = playing && !titleDone; // true on the very render the HUD first mounts, so it can wait for the card
  const cue = useCallback((name, delay, params) => game()?.audio?.cue(name, delay, params), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="app">
      <div className="game-mount" ref={mountRef} />
      {!ready && city && <LoadingScreen progress={progress} error={error} />}
      {(stage === 'hero' || heroExit) && (
        <Hero image={`${import.meta.env?.BASE_URL ?? "/"}hero/gwen-hero.jpg`} progress={progress} ready={ready} error={error}
          onBegin={() => { setSection(null); setHeroExit(true); setStage('city'); game()?.begin(); }}
          onDone={() => setHeroExit(false)}
          onPhase={setHeroPhase} />
      )}
      {stage === 'video' && <IntroVideo src={`${import.meta.env?.BASE_URL ?? "/"}video/intro.mp4`} onDone={() => setStage('hero')} />}
      {intro && <IntroOverlay progress={hud.introProgress} onSkip={() => game()?.skipIntro()} />}
      {city && ready && hud && !intro && (
        <Hud
          hud={hud}
          info={info}
          hidden={!!section}
          opening={opening}
          bootDelay={opening ? (MISSION_START_MS - 250) / 1000 : 0}
          cue={cue}
          onSelect={(id) => game()?.select(id)}
          onShoot={() => game()?.shootSelected()}
          onMute={() => game()?.setMuted(!game().audio.muted)}
          onTrees={() => game()?.toggleHeavy()}
          onVolume={(v) => game()?.setVolume(v)}
          onEnter={() => game()?.enterCurrent()}
          onRespawn={() => game()?.respawn()}
          onBack={() => { closePanel(); game()?.hold(); setHeroExit(false); setHeroPhase('idle'); setStage('hero'); }}
        />
      )}
      {city && ready && hud && !intro && hud.touch && !section && <TouchControls game={game} />}
      {opening && playing && !section && <MissionStart towers={info?.buildings?.length ?? 4} cue={cue} onDone={() => setTitleDone(true)} />}
      {section === 'contact' && ( // Contact is its own full-screen "Let's connect" scene, from the hero or the city
        <ContactScene
          closeLabel={city ? 'Return to the city' : 'Back'}
          onClose={() => (city ? closePanel() : setSection(null))}
          onTravel={(id) => (city ? (closePanel(), game()?.select(id)) : setSection(id))}
        />
      )}
      {section === 'about' && ( // About is its own full-screen editorial page too
        <AboutScene
          closeLabel={city ? 'Return to the city' : 'Back'}
          onClose={() => (city ? closePanel() : setSection(null))}
          onTravel={(id) => (city ? (closePanel(), game()?.select(id)) : setSection(id))}
        />
      )}
      {section === 'projects' && ( // Projects and Work are full-screen pages as well
        <ProjectsScene
          closeLabel={city ? 'Return to the city' : 'Back'}
          onClose={() => (city ? closePanel() : setSection(null))}
          onTravel={(id) => (city ? (closePanel(), game()?.select(id)) : setSection(id))}
        />
      )}
      {section === 'work' && (
        <WorkScene
          closeLabel={city ? 'Return to the city' : 'Back'}
          onClose={() => (city ? closePanel() : setSection(null))}
          onTravel={(id) => (city ? (closePanel(), game()?.select(id)) : setSection(id))}
        />
      )}
      {section && !FULL_PAGES.includes(section) && city && (
        <SectionPanel
          id={section}
          onClose={closePanel}
          onTravel={(id) => { closePanel(); game()?.select(id); }}
        />
      )}
      {section && !FULL_PAGES.includes(section) && stage === 'hero' && ( // opened from the hero nav bar: read it here; its links only switch sections
        <div className="hero-panel">
          <SectionPanel
            id={section}
            onClose={() => setSection(null)}
            closeLabel="Back"
            travelLabel="Also see:"
            onTravel={(id) => setSection(id)}
          />
        </div>
      )}
      {(stage === 'hero' || (city && ready && section)) && ( // one nav bar on the hero and every page (not over the city game)
        <SiteNav
          home={stage === 'hero' && !section}
          active={section}
          hidden={intro || (stage === 'hero' && heroPhase !== 'idle')}
          onBrand={() => { setSection(null); setStage('video'); }}
          onOpen={(id) => { if (city && !section) game()?.openPanel(); setSection(id); }}
          onBack={() => {
            if (section) { if (city) closePanel(); else setSection(null); }
            else if (city) { game()?.hold(); setHeroExit(false); setHeroPhase('idle'); setStage('hero'); }
          }}
        />
      )}
      {stage !== 'video' && !intro && ( // resume: fixed bottom right on the hero, every page and the city
        <ResumeButton className={`${city ? 'in-city' : ''}${city && hud?.touch ? ' rs-touch' : ''}`} />
      )}
    </div>
  );
}
