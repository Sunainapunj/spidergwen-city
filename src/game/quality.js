// Quality tier: one place that decides how heavy the scene is. 'high' (desktop) / 'low' (phones, tablets, ?q=low).
// Pure (takes its inputs), so it is unit-tested in Node.
export function pickQuality({ search = '', coarsePointer = false, width = 1280, dpr = 1, memory = 8 } = {}) {
  const q = new URLSearchParams(search).get('q');
  let tier = q === 'low' || q === 'high' ? q : (coarsePointer || width < 760 || memory <= 3 ? 'low' : 'high');
  const low = tier === 'low';
  return {
    tier,
    pixelRatio: Math.min(dpr || 1, low ? 1.5 : 2),
    shadows: !low,
    shadowMap: low ? 1024 : 2048,
    skylineCount: low ? 90 : 220,
    particles: low ? 90 : 260, // VFX pool
    ambientParticles: low ? 70 : 160,
    fogLayers: low ? 2 : 4,
    fogOctaves: low ? 2 : 4,
    fogDensity: low ? 0.0036 : 0.0032, // light daytime haze: the far city fades into the blue distance
    streaks: !low,
  };
}
