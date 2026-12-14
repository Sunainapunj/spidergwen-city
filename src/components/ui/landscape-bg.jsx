import React, { useEffect, useRef } from 'react';

// An endless landscape rolling toward the horizon, drawn by one WebGL fragment shader (written for this site; no
// library). Ridged hills are ray-marched from a camera flying forward; the near ground is deep violet, the far ground
// glows pink, ridges catch a rim light and scanner rings sweep outward. The sky is transparent, so the page's own
// background shows through. The pointer steers the camera; it holds still for reduced motion and pauses when hidden.

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform float uSteer; uniform float uLift;
uniform vec3 cNear; uniform vec3 cMid; uniform vec3 cFar; uniform vec3 cRim; uniform vec3 cRing;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// ridged fractal noise: sharp crests, soft valleys
float terrain(vec2 p){
  p *= 0.15; float a = 0.0, b = 1.0;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { float n = 1.0 - abs(noise(p) * 2.0 - 1.0); a += b * n * n; p = m * p; b *= 0.5; }
  return a * 1.9;
}

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float z = uTime * 3.2;
  vec3 ro = vec3(sin(uTime * 0.07) * 6.0, 0.0, z);
  ro.y = max(5.0, terrain(ro.xz) + 2.6) + uLift;
  float yaw = uSteer * 0.5 + sin(uTime * 0.05) * 0.12;
  vec3 rd = normalize(vec3(uv.x, uv.y + 0.1, 1.2));
  rd.xz = mat2(cos(yaw), -sin(yaw), sin(yaw), cos(yaw)) * rd.xz;

  float t = 0.4, hit = 0.0; vec3 p;
  for (int i = 0; i < 80; i++) {
    p = ro + rd * t;
    float d = p.y - terrain(p.xz);
    if (d < 0.002 * t) { hit = 1.0; break; }
    t += d * 0.55;
    if (t > 42.0) break;
  }
  if (hit < 0.5) { gl_FragColor = vec4(0.0); return; }

  vec2 e = vec2(0.03, 0.0);
  vec3 n = normalize(vec3(terrain(p.xz - e.xy) - terrain(p.xz + e.xy), 2.0 * e.x, terrain(p.xz - e.yx) - terrain(p.xz + e.yx)));
  vec3 col = mix(cNear, cMid, smoothstep(0.0, 12.0, t));
  col = mix(col, cFar, smoothstep(12.0, 35.0, t));
  float rim = pow(1.0 - max(dot(n, -rd), 0.0), 4.0) * 1.2;
  col += cRim * rim * (0.35 + 0.65 * smoothstep(2.0, 20.0, t));
  float r = length(p.xz - ro.xz);
  float f = fract(r * 0.5 - uTime * 0.6);
  col += cRing * (1.0 - smoothstep(0.0, 0.04, abs(f - 0.5))) * 0.4 * (1.0 - smoothstep(8.0, 30.0, t));
  col += (hash(gl_FragCoord.xy + floor(uTime * 24.0)) - 0.5) * 0.05;
  float a = 1.0 - smoothstep(22.0, 42.0, t);
  gl_FragColor = vec4(col * a, a);
}`;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

export default function LandscapeBg({
  className = '',
  near = '#2a1240', mid = '#0d0812', far = '#ff4fa3', rim = '#ffc2e6', ring = '#a98bff',
  speed = 1, maxDpr = 1.5,
}) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext('webgl', { premultipliedAlpha: true, antialias: false, alpha: true });
    if (!gl) return undefined; // no WebGL: the page keeps its plain background

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return undefined;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const U = (n) => gl.getUniformLocation(prog, n);
    const uRes = U('uRes'), uTime = U('uTime'), uSteer = U('uSteer'), uLift = U('uLift');
    [['cNear', near], ['cMid', mid], ['cFar', far], ['cRim', rim], ['cRing', ring]].forEach(([n, c]) => gl.uniform3fv(U(n), hex(c)));

    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let quality = 1, raf = 0, last = performance.now(), avg = 16, steer = 0, target = 0, lift = 0, liftTarget = 0;
    let time = 12; // start part-way along so the first frame already has hills in view

    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr) * quality;
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr)), h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    };
    const draw = () => {
      size();
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, time); gl.uniform1f(uSteer, steer); gl.uniform1f(uLift, lift);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      time += dt * speed;
      steer += (target - steer) * Math.min(1, dt * 2.5);
      lift += (liftTarget - lift) * Math.min(1, dt * 2);
      // adaptive quality: drop resolution when frames run long, recover when there's headroom
      avg = avg * 0.95 + dt * 1000 * 0.05;
      if (avg > 24 && quality > 0.45) { quality = Math.max(0.45, quality - 0.1); avg = 16; }
      else if (avg < 14 && quality < 1) { quality = Math.min(1, quality + 0.05); avg = 16; }
      draw();
      raf = requestAnimationFrame(frame);
    };
    const onMove = (e) => {
      target = (e.clientX / window.innerWidth - 0.5) * 2 * 0.5;
      liftTarget = (0.5 - e.clientY / window.innerHeight) * 1.2;
    };
    const start = () => { if (!raf && !still) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const onVis = () => (document.hidden ? stop() : start());

    draw();
    start();
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('resize', draw);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', draw);
      document.removeEventListener('visibilitychange', onVis);
      gl.deleteBuffer(buf); gl.deleteProgram(prog);
    };
  }, [near, mid, far, rim, ring, speed, maxDpr]);
  return <div className={`landscape-bg ${className}`} aria-hidden="true"><canvas ref={canvasRef} /></div>;
}
