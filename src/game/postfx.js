import * as THREE from 'three';

// GLSL post-processing: the "film" look on top of the scene.
//
//   scene ──► HDR target (half-float when the GPU can render to it, no MSAA)
//          ├─► bright-pass + 4-tap downsample (1/2 res)
//          │     └─► separable Gaussian blur, two widths (1/4 res)  = bloom (neon, windows, moon glow)
//          └─► composite to the canvas:
//                FXAA (edge-aware anti-aliasing, replaces MSAA) · bloom · subtle chromatic fringe at the edges
//                · film grade (restrained saturation, teal shadows, amber highlights, lifted black) · ACES filmic tone mapping
//                · sRGB output · vignette · animated film grain
//
// Safety (see README "Black-screen fix": an earlier bloom path with a half-float 4x MSAA target was suspected of a black
// screen on some GPUs): this path never uses multisampled float targets, falls back to 8-bit targets when float
// rendering is not supported, and checks its own output a few times. If the composited frame is black while a direct
// render of the same view is not, it switches itself off and the game renders straight to the canvas as before.
// `?post=0` disables it.

const FS_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const BRIGHT_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform float uThreshold, uKnee;
void main() {
  vec2 o = uTexel * 0.5;
  vec3 c = 0.25 * (texture2D(tScene, vUv + vec2(-o.x, -o.y)).rgb + texture2D(tScene, vUv + vec2(o.x, -o.y)).rgb
                 + texture2D(tScene, vUv + vec2(-o.x, o.y)).rgb + texture2D(tScene, vUv + vec2(o.x, o.y)).rgb);
  float br = max(c.r, max(c.g, c.b));
  // a single NaN / Inf pixel (an overflowing highlight) would be smeared by the blur into a flickering black square
  if (!(br < 1.0e4)) { c = vec3(0.0); br = 0.0; }
  c = min(c, vec3(32.0)); br = min(br, 32.0);
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = soft * soft / (4.0 * uKnee + 1e-4);
  float w = max(soft, br - uThreshold) / max(br, 1e-4);
  gl_FragColor = vec4(c * w, 1.0);
}`;

const BLUR_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 uDir; // texel step * spread, along one axis
void main() {
  // 9-tap Gaussian folded into 5 bilinear taps
  vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270270;
  c += (texture2D(tSrc, vUv + uDir * 1.3846153846).rgb + texture2D(tSrc, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
  c += (texture2D(tSrc, vUv + uDir * 3.2307692308).rgb + texture2D(tSrc, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
  gl_FragColor = vec4(c, 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tScene, tBloomA, tBloomB;
uniform vec2 uTexel;
uniform float uTime, uBloom, uGrain, uVignette, uFringe;

float luma(vec3 c) { c = c / (1.0 + c); return dot(c, vec3(0.299, 0.587, 0.114)); } // perceptual-ish luma of HDR input

// FXAA (after Lottes' FXAA 3.11 "console" variant): find the edge direction from luma gradients and blur along it
vec3 fxaa(vec2 uv) {
  vec3 rgbNW = texture2D(tScene, uv + vec2(-1.0, -1.0) * uTexel).rgb;
  vec3 rgbNE = texture2D(tScene, uv + vec2(1.0, -1.0) * uTexel).rgb;
  vec3 rgbSW = texture2D(tScene, uv + vec2(-1.0, 1.0) * uTexel).rgb;
  vec3 rgbSE = texture2D(tScene, uv + vec2(1.0, 1.0) * uTexel).rgb;
  vec3 rgbM = texture2D(tScene, uv).rgb;
  float lNW = luma(rgbNW), lNE = luma(rgbNE), lSW = luma(rgbSW), lSE = luma(rgbSE), lM = luma(rgbM);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.0312, lMax * 0.125)) return rgbM; // flat area: no edge
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + reduce);
  dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 a = 0.5 * (texture2D(tScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, uv + dir * -0.5).rgb + texture2D(tScene, uv + dir * 0.5).rgb);
  float lB = luma(b);
  return (lB < lMin || lB > lMax) ? a : b;
}

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 uv = vUv;
  vec2 cc = uv - 0.5;
  float r2 = dot(cc, cc);

  vec3 col = fxaa(uv);
  if (!(max(col.r, max(col.g, col.b)) < 1.0e4)) col = texture2D(tScene, uv + uTexel).rgb; // NaN / Inf guard
  col = clamp(col, 0.0, 64.0);
  // chromatic fringe: only towards the frame edges, a fraction of a pixel in the centre
  vec2 shift = cc * r2 * uFringe;
  col.r = mix(col.r, texture2D(tScene, uv + shift).r, 0.85);
  col.b = mix(col.b, texture2D(tScene, uv - shift).b, 0.85);

  vec3 bloom = texture2D(tBloomA, uv).rgb * 0.6 + texture2D(tBloomB, uv).rgb * 0.8;
  col += bloom * uBloom;

  // film grade in linear light (modern superhero-film night exterior): restrained saturation, steel-teal shadows,
  // warm amber highlights from tungsten / sodium sources, a slightly lifted (not crushed) black
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, 0.98);
  float sh = 1.0 - smoothstep(0.0, 0.18, l), hi = smoothstep(0.25, 1.4, l);
  col *= mix(vec3(1.0), vec3(0.94, 1.0, 1.06), sh * 0.4);
  col *= mix(vec3(1.0), vec3(1.04, 1.0, 0.94), hi);
  col = max(col, 0.0) + vec3(0.0016, 0.0019, 0.0024);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>

  // display-space finishing: vignette + film grain
  float vig = 1.0 - uVignette * smoothstep(0.15, 0.75, r2 * 1.6);
  gl_FragColor.rgb *= vig;
  float g = hash(uv * vec2(1931.0, 1777.0) + fract(uTime * 7.31)) - 0.5;
  gl_FragColor.rgb += g * uGrain * (1.0 - 0.6 * gl_FragColor.g);
}`;

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {{tier:string}} quality
 */
export function createPostFX(renderer, quality) {
  const low = quality.tier === 'low';
  const ext = renderer.extensions;
  const canFloat = !!(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
  const type = canFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const mkRT = (depth) => {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: depth, stencilBuffer: false, samples: 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    rt.texture.generateMipmaps = false;
    return rt;
  };
  const rtScene = mkRT(true), rtHalf = mkRT(false), rtA = mkRT(false), rtB = mkRT(false), rtC = mkRT(false);

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const fsScene = new THREE.Scene();
  fsScene.add(quad);

  const bright = new THREE.ShaderMaterial({
    vertexShader: FS_VERT, fragmentShader: BRIGHT_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tScene: { value: rtScene.texture }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1.6 }, uKnee: { value: 0.3 } },
  });
  const blur = new THREE.ShaderMaterial({
    vertexShader: FS_VERT, fragmentShader: BLUR_FRAG, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
  });
  const composite = new THREE.ShaderMaterial({
    vertexShader: FS_VERT, fragmentShader: COMPOSITE_FRAG, depthTest: false, depthWrite: false, toneMapped: true,
    uniforms: {
      tScene: { value: rtScene.texture }, tBloomA: { value: rtB.texture }, tBloomB: { value: rtC.texture },
      uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 },
      uBloom: { value: low ? 0.32 : 0.42 }, uGrain: { value: low ? 0.0 : 0.03 }, uVignette: { value: 0.18 }, uFringe: { value: low ? 0.0 : 0.003 },
    },
  });

  const size = new THREE.Vector2();
  let w = 0, h = 0;
  function setSize() {
    renderer.getDrawingBufferSize(size);
    if (size.x === w && size.y === h) return;
    w = size.x; h = size.y;
    rtScene.setSize(w, h);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1), qw = Math.max(1, w >> 2), qh = Math.max(1, h >> 2);
    rtHalf.setSize(hw, hh); rtA.setSize(qw, qh); rtB.setSize(qw, qh); rtC.setSize(qw, qh);
    bright.uniforms.uTexel.value.set(1 / w, 1 / h);
    composite.uniforms.uTexel.value.set(1 / w, 1 / h);
  }

  const pass = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(fsScene, cam); };
  const blurPass = (src, target, dx, dy) => { blur.uniforms.tSrc.value = src.texture; blur.uniforms.uDir.value.set(dx, dy); pass(blur, target); };

  // ---- self check ------------------------------------------------------------------------------------------
  const px = new Uint8Array(16 * 16 * 4);
  const sampleCanvas = () => {
    const gl = renderer.getContext();
    gl.readPixels(Math.max(0, (w >> 1) - 8), Math.max(0, (h >> 1) - 8), 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let s = 0; for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2];
    return s;
  };
  let frame = 0;
  const checks = new Set([20, 90, 300]);

  const api = {
    enabled: new URLSearchParams(window.location.search).get('post') !== '0',
    type: canFloat ? 'half-float' : '8-bit',
    render(scene, camera, time) {
      if (!api.enabled) { renderer.render(scene, camera); return; }
      setSize();
      composite.uniforms.uTime.value = time || 0;
      const prevAuto = renderer.autoClear;
      renderer.setRenderTarget(rtScene);
      renderer.render(scene, camera);
      renderer.autoClear = true;
      pass(bright, rtHalf);
      blurPass(rtHalf, rtA, 2 / w, 0);
      blurPass(rtA, rtB, 0, 2 / h);
      blurPass(rtB, rtA, 5 / w, 0);
      blurPass(rtA, rtC, 0, 5 / h);
      pass(composite, null);
      renderer.autoClear = prevAuto;
      frame++;
      if (checks.has(frame)) {
        const post = sampleCanvas();
        if (post === 0) { // black composite: is the scene really black, or is the post path failing on this GPU?
          renderer.setRenderTarget(null);
          renderer.render(scene, camera);
          if (sampleCanvas() > 0) {
            api.enabled = false;
            console.warn('[postfx] composited frame was black while the scene is not: post-processing disabled on this device');
          }
        }
      }
    },
    dispose() {
      for (const rt of [rtScene, rtHalf, rtA, rtB, rtC]) rt.dispose();
      quad.geometry.dispose(); bright.dispose(); blur.dispose(); composite.dispose();
    },
  };
  return api;
}
