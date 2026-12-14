/*
 * Closing scene, ported from floo.design: a field of work tiles on the inside of a slowly
 * turning sphere, with a call to action in the middle.
 * Based on the Marquee portfolio by Andrii Boichuk.
 * © 2026 Andrii Boichuk · https://aboichuk.com · Code: MIT License, keep this notice
 * (https://aboichuk.com/privacy/#license) · ref ab-fbf82ebd
 *
 * Ported for this project: plain JSX + CSS (no Tailwind / TypeScript; styles are the `.ct-` rules in src/styles.css),
 * Spider-Gwen palette, and the single "book a call" button replaced by a row of contact links.
 */

import React, { useEffect, useRef, useState } from 'react';

const RAD = Math.PI / 180;
const TAU = Math.PI * 2;
const clamp = (a, v, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp(0, (v - a) / (b - a), 1);
  return t * t * (3 - 2 * t);
};

// Same grid as the original: a chessboard of cells on a sphere around the camera.
function layout(W, H, safe, rows, fov, fill, nImg) {
  const F = Math.max(W, H * 1.2, 560) / 2 / Math.tan(clamp(25, fov, 65) * RAD);
  const span = 2 * Math.atan(Math.sqrt(W * H) / 2 / F);
  const l = clamp(0.7, Math.sqrt(W * H) / 1138, 1);
  const d = (span / clamp(2, rows * l, 16)) * 1.06;
  const c = clamp(0.4, fill, 0.9);
  const u = (safe.y1 - safe.y0) / 2;
  const p = Math.max(8, H / 2 - u);
  const big = F * d * c > 0.75 * p;
  const m = big ? Math.max(d, Math.atan((u + p / 2) / F)) : d;
  const h = big ? Math.min(0.6 * p, F * m * c) : F * m * c;
  const w = (h * 4) / 3;
  const I = Math.min(
    Math.floor((72 * RAD) / m),
    Math.max(1, Math.ceil((Math.atan((H / 2 + Math.abs(safe.y0 + safe.y1) / 2) / F) + h / F / 2) / m - 1e-9) - 1),
  );
  const B = Math.cos(Math.min(I * m + h / F / 2, Math.PI / 2 - 0.01));
  const D = 2 * Math.max(1, Math.floor((Math.PI * B) / ((m * 4) / 3)));
  const j = TAU / D;
  const lat = [], lon = [], img = [];
  for (let V = -I; V <= I; V++)
    for (let L = V & 1; L < D; L += 2) {
      lat.push(V * m);
      lon.push(L * j);
      img.push((((L >> 1) + (V + I) * 5) % nImg + nImg) % nImg);
    }
  return { F, w, h, W, H, safe, lat, lon, img };
}

// Projected look of one tile: visible or not, and how washed out (near the copy, at the edges).
function wash(o, lat, lon) {
  const { F, w, h, W, H, safe } = o;
  const cl = Math.cos(lat), sl = Math.sin(lat), co = Math.cos(lon), so = Math.sin(lon);
  const ctr = [F * cl * so, F * sl, F * cl * co];
  const ex = [co, 0, -so];
  const ey = [-sl * so, cl, -sl * co];
  const xs = [], ys = [];
  for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
    const z = ctr[2] + (a * w * ex[2] + b * h * ey[2]) / 2;
    if (z < 0.15 * F) return 1;
    xs.push((F * (ctr[0] + (a * w * ex[0] + b * h * ey[0]) / 2)) / z);
    ys.push((-F * (ctr[1] + (a * w * ex[1] + b * h * ey[1]) / 2)) / z);
  }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (x0 > W / 2 || x1 < -W / 2 || y0 > H / 2 || y1 < -H / 2) return 1;
  const A = cl * co;
  const mx = (F * cl * so) / A, my = (-F * sl) / A;
  const k = 1.08;
  const bx0 = mx + (x0 - mx) * k, bx1 = mx + (x1 - mx) * k, by0 = my + (y0 - my) * k, by1 = my + (y1 - my) * k;
  const ft = Math.max(
    smooth(0, 1.5 * w, Math.max(safe.x0 - 2 - bx1, bx0 - safe.x1 - 2)),
    smooth(0, 0.15 * h, Math.max(safe.y0 - 2 - by1, by0 - safe.y1 - 2)),
  );
  const X = 0.34 * smooth(0.7, 1.3, Math.hypot(mx / (W / 2), my / (H / 2)));
  const facing = cl * co - (w * Math.abs(so) + h * Math.abs(sl * co)) / 2 / F;
  return 1 - (1 - X) * ft * smooth(0.15, 0.32, facing);
}

// Link light: the floo.design shader, recoloured for Spider-Gwen (ink base, pink light, teal sparkle).
const FX = { colors: ['#15141c', '#0c0b11', '#ff4fa3', '#3fe0d0'], speed: 1, boost: 4, scale: 0.4, intensity: 1, rim: 1, lens: 1.4, follow: 8, fill: 0.6 };
const FX_SHADER = `precision mediump float;
uniform vec2 R,Q,E;uniform vec3 A,B,C,D;uniform float T,H,K,M,P,S,I,Z,W,L,O,X;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fb(vec2 p){return .5*n(p)+.25*n(p*2.)+.125*n(p*4.)+.0625*n(p*8.);}
void main(){
float a=R.x/R.y,t=T,r=O;
vec2 u=gl_FragCoord.xy/R,p=(2.*gl_FragCoord.xy-R)/R.y,d=abs(p)-vec2(a-r,1.-r);
float e=clamp(r-length(max(d,0.))-min(max(d.x,d.y),0.),0.,1.);
vec2 q=p*S;
for(float j=2.;j<5.;j++)q+=.6*sin(q.yx*j*2.5+t*vec2(1.,-.7)+j*vec2(1.7,2.9))/j;
float v0=.5+.5*sin(length(q)*2.4-t*.4);
vec2 w=u*vec2(2.,1.)*2.;
float n1=fb(w+t*.5),n2=fb(w+n1+vec2(t,t*1.2)*.5),b=smoothstep(.2,1.,u.x);
float e2=abs(e-X),fo=X>0.?smoothstep(0.,X,e):1.;
float rim=smoothstep((mix(.15,.35,n2)*mix(1.,1.4,H)+K*.15)*W,0.,e2)*mix(.6,1.5,b)*fo;
float sp=smoothstep(.03,0.,abs(e-X-.12+n1*.08))*mix(.5,2.,b)*W;
float l=smoothstep(L,0.,length(p-Q)),k=smoothstep(L*2.5,0.,length(p-Q));
vec3 c=mix(mix(A,B,smoothstep(.65,0.,u.y)),C,smoothstep(.15,.95,v0)*l*I*mix(.6,1.,H)*.55)-(A-C)*rim*(.06+.3*k)+D*sp*.25*k;
c+=C*K*exp(-length(u-.5)*6.)*.4;
gl_FragColor=vec4(c,1.);}`;

/** One contact link: pill with an icon disc, label and detail, and the WebGL light on hover. */
function GlowLink({ href, icon, label, sub, external, onHot }) {
  const ref = useRef(null);
  const fxRef = useRef(null);

  useEffect(() => {
    const el = ref.current, cv = fxRef.current;
    if (!el || !cv) return undefined;
    const enter = () => onHot(true), leave = () => onHot(false);
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('focus', enter);
    el.addEventListener('blur', leave);
    const off = () => {
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('focus', enter);
      el.removeEventListener('blur', leave);
    };
    if (matchMedia('(prefers-reduced-motion: reduce), (hover: none)').matches) return off;
    const gl = cv.getContext('webgl', { antialias: false, depth: false, alpha: false });
    if (!gl) return off;
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FX_SHADER));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return off;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const U = {};
    for (const c of 'RQEABCDTHKMPSIZWLOX') U[c] = gl.getUniformLocation(prog, c);
    const cols = FX.colors.map((hx) => [0, 2, 4].map((i) => parseInt(hx.slice(1 + i, 3 + i), 16) / 255));
    const s = { t: Math.random() * 20, h: 0, k: 0, p: 0, x: 0, y: 0, tx: 0, ty: 0, ex: 0, ey: 0 };
    const at = (e) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) / r.height) * 2 - r.width / r.height, 1 - ((e.clientY - r.top) / r.height) * 2];
    };
    const penter = (e) => { [s.tx, s.ty] = at(e); if (s.p < 0.01) [s.ex, s.ey] = at(e); };
    const pmove = (e) => { [s.tx, s.ty] = at(e); };
    const pdown = () => { s.k = 1; };
    el.addEventListener('pointerenter', penter);
    el.addEventListener('pointermove', pmove);
    el.addEventListener('pointerdown', pdown);
    let raf = 0, last = 0, on = false;
    const frame = (now) => {
      const o = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(el.clientWidth * dpr), h = Math.round(el.clientHeight * dpr);
      if (w && h) {
        const hot = el.matches(':hover, :focus-visible') ? 1 : 0;
        s.h += (hot - s.h) * (1 - Math.exp(-o * 8));
        s.k *= Math.exp(-o * 4);
        s.t += o * FX.speed * (1 + (FX.boost - 1) * s.h);
        if (!el.matches(':hover')) {
          s.tx = hot ? 0 : Math.sin(s.t * 0.6) * (w / h - 1) * 0.8;
          s.ty = hot ? 0 : Math.cos(s.t * 0.45) * 0.35;
          if (hot && s.p < 0.01) s.ex = s.ey = 0;
        }
        const f = 1 - Math.exp(-o * FX.follow);
        s.x += (s.tx - s.x) * f;
        s.y += (s.ty - s.y) * f;
        s.p = Math.min(1, Math.max(0, s.p + (hot ? o : -o * 1.6) / FX.fill));
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        gl.viewport(0, 0, w, h);
        gl.uniform2f(U.R, w, h);
        gl.uniform2f(U.Q, s.x, s.y);
        gl.uniform2f(U.E, s.ex, s.ey);
        'ABCD'.split('').forEach((c, m) => gl.uniform3f(U[c], cols[m][0], cols[m][1], cols[m][2]));
        const v = [s.t, s.h, s.k, 3, s.p * s.p * (3 - 2 * s.p), FX.scale, FX.intensity, 0, FX.rim, FX.lens, 1, 0];
        [...'THKMPSIZWLOX'].forEach((c, m) => gl.uniform1f(U[c], v[m]));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        el.classList.add('is-gl');
      }
      raf = on ? requestAnimationFrame(frame) : 0;
    };
    const io = new IntersectionObserver(([e]) => {
      on = e.isIntersecting;
      if (on && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    });
    io.observe(el);
    return () => {
      on = false;
      cancelAnimationFrame(raf);
      io.disconnect();
      off();
      el.removeEventListener('pointerenter', penter);
      el.removeEventListener('pointermove', pmove);
      el.removeEventListener('pointerdown', pdown);
      el.classList.remove('is-gl');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [onHot]);

  return (
    <a ref={ref} href={href} className="ct-btn" {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}>
      <canvas ref={fxRef} className="ct-fx" aria-hidden="true" />
      <span className="ct-av" aria-hidden="true">{icon}</span>
      <span className="ct-txt">
        <span className="ct-lab">{label}</span>
        <span className="ct-sub">{sub}</span>
      </span>
    </a>
  );
}

/**
 * Tiles on a turning sphere around a centred block of copy.
 * props: kicker, title, text, links [{ href, icon, label, sub, external }], tiles [{ src, title, tag }],
 * speed, boost, rows, fov, fill, background, height, className, children (rendered above the copy, e.g. a close button)
 */
export function ClosingTiles({
  kicker, title = 'Let’s connect', text, links = [], tiles = [],
  speed = 1.3, boost = 2.5, rows = 10, fov = 47, fill = 0.9,
  background = '#050505', height = '100svh', className = '', children,
}) {
  const rootRef = useRef(null);
  const fieldRef = useRef(null);
  const copyRef = useRef(null);
  const tileEls = useRef([]);
  const [lay, setLay] = useState(null);
  const [focus, setFocus] = useState(-1);
  const live = useRef({ speed, boost, focus: -1, hot: false });
  live.current.speed = speed;
  live.current.boost = boost;
  live.current.focus = focus;
  const onHot = useRef((v) => { live.current.hot = v; }).current;

  // Lay out the grid from the section size and where the copy sits.
  useEffect(() => {
    const root = rootRef.current, copy = copyRef.current;
    if (!root || !copy || !tiles.length) return undefined;
    const run = () => {
      const r = root.getBoundingClientRect(), c = copy.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const mg = r.width < 768 ? 32 / 3 : 16;
      const safe = { x0: c.left - cx - mg, y0: c.top - cy - mg, x1: c.right - cx + mg, y1: c.bottom - cy + mg };
      setLay(layout(r.width, r.height, safe, rows, fov, fill, tiles.length));
    };
    run();
    const ro = new ResizeObserver(run);
    ro.observe(root);
    ro.observe(copy);
    return () => ro.disconnect();
  }, [rows, fov, fill, tiles.length]);

  // Turn the sphere: autoplay spin, drag with inertia, boost while a link is hovered.
  useEffect(() => {
    const field = fieldRef.current;
    if (!lay || !field) return undefined;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let t = 0, drag = 0, vel = 0, push = 0, rate = reduce ? 1 : live.current.boost, last = performance.now(), raf = 0, down = null;

    const frame = (now) => {
      const dt = Math.min(0.034, (now - last) / 1000);
      last = now;
      const target = live.current.hot ? live.current.boost : 1;
      rate += (target - rate) * (1 - Math.exp(-dt / (target > rate ? 0.23 : 1.17)));
      if (!reduce && live.current.focus < 0) t += dt * live.current.speed * rate;
      if (!down) {
        vel = reduce ? 0 : (vel + push) * 0.972;
        push *= 0.965;
        drag += vel * dt * 60;
      }
      for (let i = 0; i < lay.lat.length; i++) {
        const el = tileEls.current[i];
        if (!el) continue;
        let lon = (lay.lon[i] + 4 * RAD * t + drag) % TAU;
        if (lon < 0) lon += TAU;
        if (lon > Math.PI) lon -= TAU;
        const lat = lay.lat[i];
        const wsh = Math.abs(lon) > 1.45 ? 1 : wash(lay, lat, lon);
        if (wsh >= 0.995) {
          if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
          continue;
        }
        el.style.visibility = 'visible';
        el.style.opacity = (1 - wsh).toFixed(3);
        el.style.pointerEvents = wsh > 0.6 ? 'none' : 'auto';
        el.style.transform = `translateZ(${lay.F}px) rotateY(${-lon}rad) rotateX(${-lat}rad) translateZ(${-lay.F}px)`;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const onDown = (e) => {
      if (e.button !== 0) return;
      down = { x: e.clientX, id: e.pointerId, moved: false };
      vel = push = 0;
    };
    const onMove = (e) => {
      if (!down || e.pointerId !== down.id) return;
      const dx = e.clientX - down.x;
      if (!down.moved && Math.abs(dx) < 4) return;
      if (!down.moved) {
        down.moved = true;
        field.setPointerCapture(e.pointerId);
        field.style.cursor = 'grabbing';
      }
      down.x = e.clientX;
      drag += dx / lay.F;
      push += ((dx / lay.F) * 0.24 - push) * 0.36;
    };
    const onUp = (e) => {
      if (!down || e.pointerId !== down.id) return;
      const moved = down.moved;
      down = null;
      field.style.cursor = '';
      if (field.hasPointerCapture(e.pointerId)) field.releasePointerCapture(e.pointerId);
      if (!moved) {
        const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-tile]');
        if (hit && field.contains(hit)) setFocus(Number(hit.dataset.tile));
      }
    };
    field.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      cancelAnimationFrame(raf);
      field.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [lay]);

  useEffect(() => {
    if (focus < 0) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setFocus(-1); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [focus]);

  const focused = focus >= 0 && lay ? tiles[lay.img[focus]] : null;

  return (
    <section ref={rootRef} className={`ct-root ${className}`} style={{ height, background }}>
      <div ref={fieldRef} className="ct-field" style={{ perspective: lay ? `${lay.F}px` : undefined, opacity: lay ? 1 : 0, zIndex: focused ? 4 : 1 }} aria-hidden="true">
        <div className="ct-origin">
          {lay?.lat.map((_, i) => {
            const tile = tiles[lay.img[i]];
            return (
              <div key={i} ref={(el) => { tileEls.current[i] = el; }} data-tile={i} className="ct-tile"
                style={{ width: lay.w, height: lay.h, left: -lay.w / 2, top: -lay.h / 2, visibility: 'hidden' }}>
                <img src={tile.src} alt="" draggable={false} decoding="async" />
              </div>
            );
          })}
        </div>
      </div>

      {focused && (
        <div className="ct-focus" onClick={() => setFocus(-1)} role="dialog" aria-label={focused.title || 'Work preview'}>
          <img src={focused.src} alt={focused.title || ''} />
          {(focused.title || focused.tag) && (
            <div className="ct-cap">
              {focused.title && <div className="ct-cap-t">{focused.title}</div>}
              {focused.tag && <div className="ct-cap-s">{focused.tag}</div>}
            </div>
          )}
        </div>
      )}

      <div ref={copyRef} className="ct-copy" style={{ opacity: focused ? 0 : 1, pointerEvents: focused ? 'none' : undefined }}>
        {kicker && <div className="ct-kicker">{kicker}</div>}
        <h2 className="ct-title">{title}</h2>
        {text && <p className="ct-text">{text}</p>}
        <div className="ct-links">
          {links.map((l) => <GlowLink key={l.label} {...l} onHot={onHot} />)}
        </div>
      </div>
      {children}
    </section>
  );
}

export default ClosingTiles;
