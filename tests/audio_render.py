"""Offline-renders every synthesised sound in headless Chrome and measures it (peak, RMS, NaN, duration, silence).
Needs the dev server:  npm run dev  (default http://localhost:5173).   Usage: python3 tests/audio_render.py [url]
This verifies the sounds are finite, audible, not clipping and not absurdly long. It cannot tell you whether they sound GOOD."""
import sys, json
from playwright.sync_api import sync_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5173/'
JS = """async () => {
  const { SFX } = await import('/src/game/sfx.js');
  const out = {};
  for (const [name, build] of Object.entries(SFX)) {
    const sr = 44100, ctx = new OfflineAudioContext(1, sr * 3, sr);
    const bus = ctx.createGain(); bus.connect(ctx.destination);
    let dur = 0;
    try { dur = build(ctx, bus, 0.05, { rate: 1, level: 1, surface: 'roof', speed: 1, impact: 8, hard: true }); } catch (e) { out[name] = { error: String(e) }; continue; }
    const buf = await ctx.startRendering(); const d = buf.getChannelData(0);
    let peak = 0, sum = 0, nan = 0, last = 0;
    for (let i = 0; i < d.length; i++) { const v = d[i]; if (!Number.isFinite(v)) { nan++; continue; } const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; if (a > 0.002) last = i; }
    out[name] = { dur: +dur.toFixed(2), peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4), nan, audibleUntil: +(last / sr).toFixed(2) };
  }
  return out;
}"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(); pg.goto(URL); pg.wait_for_timeout(1500)
    res = pg.evaluate(JS); b.close()
bad = 0
for k, v in res.items():
    flag = ''
    if 'error' in v: flag = 'ERROR'
    elif v['nan']: flag = 'NaN'
    elif v['peak'] < 0.01: flag = 'SILENT'
    elif v['peak'] > 0.98: flag = 'CLIPS'
    elif v['audibleUntil'] > 2.5: flag = 'TOO LONG'
    bad += bool(flag)
    print(f"{k:14s} {json.dumps(v)} {flag}")
print('FAIL' if bad else 'OK: all sounds finite, audible, not clipping', f'({bad} problems)')
sys.exit(1 if bad else 0)
