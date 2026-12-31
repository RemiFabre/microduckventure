// ============================================================================
// Renderer, render targets, post chain and adaptive resolution.
// The pipeline follows Abyssal Garden (MIT, Maksymilian Dendura): HDR scene target, animated water texture
// (caustics + surface slope), half-resolution light shafts, bloom chain, filmic composite; and its way of holding
// 60 fps: fewer pixels first, then a shorter draw distance. Shaders ported from its WGSL to GLSL ES 3.00.
// ============================================================================
import * as THREE from 'three';
import { pickQuality, createGovernor, createFrameLog, RUNGS } from './quality.js';
import { G, GLSL_COMMON, FS_VERT } from './shaderlib.js';
import { min, max, round, sqrt } from './math.js';

// The quality choice (Auto, or a level under Options) and its governor live in quality.js; pickQuality is still
// exported from here for main.js.
export { pickQuality };

const NOISE = /* glsl */`
float h31(vec3 p) { vec3 q = fract(p * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 h33(vec3 p) { vec3 q = fract(p * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yxx) * q.zyx); }
`;
const HEAD = /* glsl */`precision highp float; precision highp int; in vec2 vUv; layout(location = 0) out highp vec4 fragColor;`;

// animated water texture: r = caustic, ba = surface slope
const F_WATER = (size) => HEAD + /* glsl */`
uniform float uTime;
const float TAU = 6.2831853;
float caus(vec2 uv, float t) {
  vec2 p = uv * TAU; vec2 i = p; float c = 0.;
  for (int n = 1; n <= 5; n++) {
    float tt = t * (1. - 3.5 / float(n));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    float s = sin(i.x + tt), k = cos(i.y + tt);
    c += abs(s * k) / (1.25 * sqrt(s * s + k * k) + 1e-4);
  }
  c = 1.17 - pow(c / 5., 1.4);
  return pow(abs(c), 8.);
}
const vec3 WK[10] = vec3[10](vec3(1., 2., 1.), vec3(-2., 1., .9), vec3(3., 1., .6), vec3(1., -4., .5), vec3(4., 3., .4),
  vec3(-3., 5., .32), vec3(6., -2., .28), vec3(5., 7., .2), vec3(-8., 3., .18), vec3(2., 11., .14));
void main() {
  vec2 uv = gl_FragCoord.xy / ${size}.; float t = uTime;
  float c = caus(uv, t * .45 + 23.);
  vec2 wu = uv + .02 * vec2(sin(TAU * (uv.y * 2. + .1 * t)), cos(TAU * (uv.x * 3. - .07 * t)));
  vec2 s = vec2(0.);
  for (int i = 0; i < 10; i++) {
    vec3 k = WK[i];
    s += k.xy * k.z * cos(dot(k.xy, wu) * TAU + t * (.5 + .35 * sqrt(length(k.xy))) * ((i & 1) == 0 ? 1. : -1.) + float(i) * 1.7);
  }
  fragColor = vec4(c, c, s * .06);
}`;

// rock detail texture (tileable): rg = slope, b = height, a = mottling
const F_DETAIL = (size) => HEAD + NOISE + /* glsl */`
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
float hp(vec2 p, float per) { return h31(vec3(p - per * floor(p / per), per)); }
float tn(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(hp(i, per), hp(i + vec2(1., 0.), per), u.x), mix(hp(i + vec2(0., 1.), per), hp(i + vec2(1., 1.), per), u.x), u.y);
}
float tf(vec2 uv, float per, int n) { float a = .5, s = 0., pr = per; for (int i = 0; i < n; i++) { s += a * tn(uv * pr + float(i) * 7.3, pr); pr *= 2.; a *= .5; } return s / (1. - 2. * a); }
vec3 tw(vec2 p, float per) {
  vec2 i = floor(p), f = fract(p); vec2 d = vec2(9.); float id = 0.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec2 o = vec2(float(x), float(y)); vec2 c = i + o; vec2 cw = c - per * floor(c / per);
    vec3 hh = h33(vec3(cw, per)); vec2 r = o + hh.xy - f; float l = dot(r, r);
    if (l < d.x) { d.y = d.x; d.x = l; id = hh.z; } else if (l < d.y) { d.y = l; }
  }
  return vec3(sqrt(d), id);
}
float H(vec2 uv) {
  vec2 wq = uv + .11 * (vec2(tf(uv, 3., 4), tf(uv + .5, 3., 4)) - .5);
  float f = tf(wq, 3., 8);
  float r1 = 1. - abs(tf(wq + 1.7, 5., 6) * 2. - 1.);
  float cr = min(abs(tf(wq + 4.1, 4., 5) * 2. - 1.) * 7., 1.);
  float cr2 = min(abs(tf(wq.yx + 2.3, 9., 4) * 2. - 1.) * 9., 1.);
  vec3 pt = tw(wq * 29., 29.);
  float pit = (1. - ss(.0, .34, pt.x)) * step(.62, pt.z);
  return f * .50 + r1 * r1 * .24 + cr * cr2 * .26 - pit * .07;
}
void main() {
  vec2 uv = gl_FragCoord.xy / ${size}.; float e = 1. / ${size}.;
  float h = H(uv);
  float gx = H(uv + vec2(e, 0.)) - H(uv - vec2(e, 0.)), gy = H(uv + vec2(0., e)) - H(uv - vec2(0., e));
  vec2 s = clamp(vec2(gx, gy) * ${size}. * .5 * .075, vec2(-1.), vec2(1.));
  fragColor = vec4(-s * .5 + .5, h, tf(uv + 3.7, 3., 5));
}`;

// bloom chain
const F_DOWN0 = HEAD + /* glsl */`
uniform sampler2D t; uniform vec2 e;
uniform vec4 s;  // the source's drawn corner: xy its size in uv, zw the last texel centre it may read
// a NaN or Inf texel (one bad pixel of any scene shader) would be smeared by the chain into a black square: dropped
// here with a bit test (an all-ones exponent), which no fast-math compiler can fold away as it may isnan()
bool bad(vec3 c) { return any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u))); }
// and a negative colour (alpha over 1 under premultiplied blending makes one) is clamped to 0: with its largest
// channel at -1 or below, 1 / (1 + max) is infinite or negative and the chain made a NaN square from finite pixels
vec4 kar(vec3 c) { if (bad(c)) return vec4(0.); c = clamp(c, vec3(0.), vec3(24.)); float w = 1. / (1. + max(c.r, max(c.g, c.b))); return vec4(c * w, w); }
void main() {
  vec2 u = vUv * s.xy;
  vec4 m = kar(texture(t, min(u + e * vec2(-1., -1.), s.zw)).rgb) + kar(texture(t, min(u + e * vec2(1., -1.), s.zw)).rgb)
         + kar(texture(t, min(u + e * vec2(-1., 1.), s.zw)).rgb) + kar(texture(t, min(u + e * vec2(1., 1.), s.zw)).rgb);
  if (m.a <= 0.) { fragColor = vec4(0., 0., 0., 1.); return; }
  fragColor = vec4(m.rgb / m.a, 1.);
}`;
const F_DOWN = HEAD + /* glsl */`
uniform sampler2D t; uniform vec2 e; uniform vec4 s;
void main() { vec2 u = vUv * s.xy; fragColor = (texture(t, min(u + e * vec2(-1., -1.), s.zw)) + texture(t, min(u + e * vec2(1., -1.), s.zw)) + texture(t, min(u + e * vec2(-1., 1.), s.zw)) + texture(t, min(u + e * vec2(1., 1.), s.zw))) * .25; }`;

// volumetric light shafts under water (half resolution): the caustic pattern carried down the sun direction
const F_RAYS = (n) => HEAD + GLSL_COMMON + /* glsl */`
uniform sampler2D tDepth;
uniform vec3 uCR, uCU, uCF;
uniform vec2 uNF;
uniform float uRays, uWL; // uWL: mip levels coarser for the shafts' pattern on the light rungs
uniform int uN;     // steps (the quality's), at most ${n}
uniform vec4 uDS;   // the depth's drawn corner (as s in the bloom)
void main() {
  float dp = texture(tDepth, min(vUv * uDS.xy, uDS.zw)).r;
  vec2 nd = vUv * 2. - 1.;
  vec3 rv = uCF + uCR * nd.x + uCU * nd.y; float rl = length(rv); vec3 rd = rv / rl;
  float zl = uNF.x * uNF.y / (uNF.y - dp * (uNF.y - uNF.x));
  float tm = min(zl * rl, 110.);
  if (rd.y > 1e-4) tm = min(tm, -uCam.y / rd.y);
  tm = max(tm, 0.);
  float dt = tm / float(uN); float j = ign(gl_FragCoord.xy);
  vec3 acc = vec3(0.);
  for (int i = 0; i < ${n}; i++) {
    if (i >= uN) break;
    float t = (float(i) + j) * dt; vec3 p = uCam + rd * t;
    vec2 q = p.xz - uSun.xz * (p.y / uSun.y);
    float pat = ss(.85, 1.45, textureLod(uWaterTex, q / 27., 2.5 + uWL).r) * ss(.72, 1.3, textureLod(uWaterTex, q.yx / 11. + .3, 2. + uWL).r); // wider shafts // sea pass
    float mist = textureLod(uDetailTex, p.xz * .006 + p.y * .013, 3.).a; // sea pass: clouds of fine silt where the shafts show more, as Abyssal Garden's mist
    acc += exp(-SIG * t + KD * (p.y / uSun.y)) * (.02 + pat * 9.) * (1. - .8 * kelpShade(p)) * (.55 + 1.5 * mist * mist); // sea pass: the kelp's shade
  }
  float mu = max(dot(rd, uSun), 0.); float ph = .2 + 2. * mu * mu * mu;
  fragColor = vec4(min(acc * dt * SIG * (WCOL + vec3(.04, .07, .05)) * SUNC * ph * uRays, vec3(20.)), zl);
}`;

// final composite: shafts, bloom, speed blur, exposure, vignette, filmic curve, dither
const F_POST = HEAD + /* glsl */`
uniform sampler2D tS, tR, tB;
uniform vec4 uFx;      // exposure, rays on, speed blur amount, flash
uniform vec4 uFx2;     // blur centre xy, bloom strength, vignette
uniform vec3 uRush;    // speed lines: strength, time, the picture's width over its height
float h11(float n) { return fract(sin(n * 127.1) * 43758.5453); }
uniform vec3 uTint;
uniform vec4 uSS, uSR, uSB; // the drawn corners of the scene, the shafts and the bloom (as s in the bloom)
uniform float uLift;  // the deep sea's warm blacks (0 above the water and in space)
uniform float uSat;   // FROM LAB: how much colour is kept (0.93; less in the storm)
// the menu's veil (it was a CSS filter on the canvas, which the browser's compositor re-blurred at every frame of its
// 0.8 s transition): x its amount 0..1, y a gain, zw the tent's reach in tV (uv); tV one bloom level, uSV its drawn corner
uniform sampler2D tV;
uniform vec4 uVeil, uSV;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
vec3 tmap(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
vec3 veilAt(vec2 p) { return texture(tV, clamp(p, uSV.xy - uSV.zw, uSV.zw)).rgb; } // (within tV's drawn corner: half a texel to the last centre)
void main() {
  float vl = uVeil.x;
  vec2 uv = vUv;
  if (vl > 0.) uv = (uv - .5) / (1. + .06 * vl) + .5; // the veil's 6 % zoom, from the middle
  vec3 c;
  if (uFx.z > .002) {
    // speed: smear along the lines that run out from where we are heading
    vec2 dir = (uv - uFx2.xy) * uFx.z; float j = ign(gl_FragCoord.xy) - .5;
    c = vec3(0.);
    // the near end of the smear leans blue, the far end red: a little colour fringe that reads as speed
    for (int i = 0; i < 6; i++) { float t = (float(i) + .5) / 6.; c += texture(tS, min(max(uv - dir * ((float(i) + j) / 6.), 0.) * uSS.xy, uSS.zw)).rgb * mix(vec3(1.), vec3(2. * t, 1., 2. - 2. * t), .6); }
    c /= 6.;
  } else c = texture(tS, min(uv * uSS.xy, uSS.zw)).rgb;
  c += texture(tR, min(uv * uSR.xy, uSR.zw)).rgb * uFx.y;
  vec3 bl = texture(tB, min(uv * uSB.xy, uSB.zw)).rgb;
  // a NaN or Inf pixel left by a scene shader shows as a black or white dot: the bloom (made finite) stands in for it
  if (any(equal(floatBitsToUint(c) & uvec3(0x7f800000u), uvec3(0x7f800000u)))) c = bl;
  c = mix(c, bl, .06 * uFx2.z) + bl * .03 * uFx2.z;
  if (vl > 0.) { // the veil's blur (the old CSS blur of .9vmax): a bloom level picked for the picture's size, and a tent
    vec2 p = uv * uSV.xy, e = uVeil.zw;
    vec3 v = veilAt(p) * .25 + (veilAt(p + vec2(e.x, 0.)) + veilAt(p - vec2(e.x, 0.)) + veilAt(p + vec2(0., e.y)) + veilAt(p - vec2(0., e.y))) * .125
           + (veilAt(p + e) + veilAt(p - e) + veilAt(p + vec2(e.x, -e.y)) + veilAt(p + vec2(-e.x, e.y))) * .0625;
    c = mix(c, v * uVeil.y + bl * .03 * uFx2.z, vl);
  }
  c = c * uFx.x * uTint + uFx.w;
  if (uRush.x > .01) {
    // speed lines: thin bright strokes that run out from where we are heading, more of them, longer and nearer the
    // middle as the speed and the gear go up
    vec2 p = (uv - uFx2.xy) * vec2(uRush.z, 1.);
    float r = length(p), a = atan(p.y, p.x) / 6.2831853 + .5, k = min(uRush.x, 1.6), s = 0.;
    for (int i = 0; i < 2; i++) {
      float n = i == 0 ? 64. : 117., q = a * n, id = floor(q), f = fract(q) - .5;
      float h = h11(id * 1.7 + float(i) * 7.), h2 = h11(id * 3.1 + 2.), h3 = h11(id * 5.3 + 9.);
      // each stroke flies outwards from the middle and fades (no flicker: it moves)
      float ph = fract(uRush.y * mix(1.1, 2.4, h) * (.7 + .5 * k) + h2 * 7.);
      float on = step(h3, .16 + .3 * min(k, 1.3));
      float head = mix(.16, 1.25, ph), tail = head - (.1 + .34 * k) * (.5 + ph);
      float len = smoothstep(tail, mix(tail, head, .7), r) * (1. - smoothstep(head, head + .03, r));
      float w = 1. - smoothstep(0., mix(.05, .15, h2), abs(f));
      s += on * len * w * sin(3.14159 * ph) * (i == 0 ? 1. : .6);
    }
    c += vec3(.9, .96, 1.) * s * (.26 + .3 * min(k, 1.5));
  }
  vec2 q = uv - .5;
  c *= 1. - dot(q, q) * uFx2.w;
  c = tmap(c);
  float l0 = dot(c, vec3(.2126, .7152, .0722));
  float l = mix(l0, l0 * l0 * (3. - 2. * l0), .55);
  c *= l / max(l0, 1e-4);
  c = mix(c, vec3(l), smoothstep(.55, 1., l) * .1);
  c = mix(vec3(l), c, uSat) + vec3(.008, .002, 0.) * uLift;
  c = pow(max(c, vec3(0.)), vec3(1. / 2.2));
  c *= 1. - .45 * vl; // the veil's darkening (the old CSS brightness(.55))
  float n = ign(gl_FragCoord.xy) + ign(gl_FragCoord.xy + 37.) - 1.;
  fragColor = vec4(c + n / 255., 1.);
}`;

export function createGL(canvas, Q) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  const gl = renderer.getContext();
  if (!renderer.capabilities.isWebGL2) throw new Error('This game needs WebGL 2.', { cause: 1 });
  const hdrOK = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  if (!hdrOK) throw new Error('This device cannot draw to HDR textures.', { cause: 1 });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  renderer.setPixelRatio(1);
  renderer.sortObjects = true;

  const fsGeo = new THREE.BufferGeometry();
  fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const fsMesh = new THREE.Mesh(fsGeo); fsMesh.frustumCulled = false;
  const fsCam = new THREE.Camera();
  const mat = (frag, uniforms = {}, extra = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, ...extra });
  const pass = (m, target) => { fsMesh.material = m; renderer.setRenderTarget(target); renderer.render(fsMesh, fsCam); };
  const HF = THREE.HalfFloatType;
  const rt = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: HF, format: THREE.RGBAFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false, ...o });

  // ---- static + animated textures
  const waterRT = rt(Q.WATER, Q.WATER, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const mWater = mat(F_WATER(Q.WATER), { uTime: G.uTime });
  G.uWaterTex.value = waterRT.texture;
  const detailRT = new THREE.WebGLRenderTarget(Q.DETAIL, Q.DETAIL, { type: THREE.UnsignedByteType, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  detailRT.texture.anisotropy = Q.tier > 1 ? 1 : min(8, renderer.capabilities.getMaxAnisotropy());
  pass(mat(F_DETAIL(Q.DETAIL)), detailRT);
  G.uDetailTex.value = detailRT.texture;

  const TI = min(max(Q.tier | 0, 0), 2);
  const PIXTOP = Q.soft ? 960 * 540 : Q.mob ? (Q.auto ? 1600 * 900 : [1600 * 900, 1600 * 900, 960 * 540][TI]) : (Q.auto ? 2560 * 1440 : [2560 * 1440, 1920 * 1080, 1280 * 720][TI]);
  const PIXMIN = Q.soft ? 15e4 : Q.mob ? 22e4 : 4e5;
  const st = { W: 0, H: 0, AW: 0, AH: 0, DW: 0, DH: 0, top: PIXTOP, pix: PIXTOP, px: 1, det: 1, fixed: false, rung: 0, aa: Q.AA, rays: Q.RAYN, nb: 5, water: 2, hz: 60, step: 1000 / 60 };
  let sceneRT = null, raysRT = null, bloom = [], veilRT = null, dynFast = null;
  const samplesWarm = new Set(); // (the MSAA levels whose pipelines are built: warmSamples below)
  const NB = Q.tier > 1 ? 4 : 5;
  const mRays = mat(F_RAYS(Q.RAYN), { ...G, tDepth: { value: null }, uCR: { value: new THREE.Vector3() }, uCU: { value: new THREE.Vector3() }, uCF: { value: new THREE.Vector3() }, uWL: { value: 0 }, uNF: { value: new THREE.Vector2(0.2, 500) }, uRays: { value: 0.54 }, uN: { value: Q.RAYN }, uDS: { value: new THREE.Vector4(1, 1, 1, 1) } });
  const mDown0 = mat(F_DOWN0, { t: { value: null }, e: { value: new THREE.Vector2() }, s: { value: new THREE.Vector4(1, 1, 1, 1) } });
  const mDown = mat(F_DOWN, { t: { value: null }, e: { value: new THREE.Vector2() }, s: { value: new THREE.Vector4(1, 1, 1, 1) } });
  const mUp = mat(F_DOWN, { t: { value: null }, e: { value: new THREE.Vector2() }, s: { value: new THREE.Vector4(1, 1, 1, 1) } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
  const mPost = mat(F_POST, { tS: { value: null }, tR: { value: null }, tB: { value: null }, uSS: { value: new THREE.Vector4(1, 1, 1, 1) }, uSR: { value: new THREE.Vector4(1, 1, 1, 1) }, uSB: { value: new THREE.Vector4(1, 1, 1, 1) }, uFx: { value: new THREE.Vector4(0.62, 1, 0, 0) }, uFx2: { value: new THREE.Vector4(0.5, 0.5, 1, 0.55) }, uRush: { value: new THREE.Vector3(0, 0, 1) }, uLift: { value: 1 }, uSat: { value: 0.93 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, tV: { value: null }, uVeil: { value: new THREE.Vector4() }, uSV: { value: new THREE.Vector4(1, 1, 1, 1) } });
  // a target's drawn corner, for the shaders: its size in uv, and the last texel centre that may be read
  const VEILGAIN = 1.2; // (the first downsample weighs bright pixels less: without it the veil came out 3 to 13 % darker than the CSS one)
  const corner = (t, v) => { const w = t.viewport.z, h = t.viewport.w; return v.set(w / t.width, h / t.height, (w - 0.5) / t.width, (h - 0.5) / t.height); };
  const dropTargets = (list) => { for (const t of list) if (t) { t.depthTexture?.dispose(); t.dispose(); } };
  function makeScene(AW, AH, aa) {
    dropTargets([sceneRT]);
    const depthTexture = new THREE.DepthTexture(AW, AH); depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = depthTexture.magFilter = THREE.NearestFilter;
    sceneRT = rt(AW, AH, { depthBuffer: true, depthTexture, samples: aa });
    samplesWarm.add(aa); // (drawn at from now on: its pipelines get built)
  }
  function resize() {
    const dpr = min(devicePixelRatio || 1, 3);
    st.DW = max(2, round(canvas.clientWidth * dpr)); st.DH = max(2, round(canvas.clientHeight * dpr));
    const D = st.DW * st.DH, top = min(PIXTOP, D);
    if (top !== st.top) { st.top = top; st.pix = max(PIXMIN, top * st.px); } // (a new window: the rung's share of its pixels)
    const fit = (p) => { const s = min(1, sqrt(p / D)); return [max(2, round(st.DW * s) & ~1), max(2, round(st.DH * s) & ~1)]; };
    const [w, h] = fit(min(st.pix, st.top)), [tw, th] = fit(st.top);
    const AW = max(w, tw), AH = max(h, th), newSize = AW !== st.AW || AH !== st.AH;
    if (!newSize && sceneRT && sceneRT.samples === st.aa && w === st.W && h === st.H) return false;
    if (newSize) {
      dropTargets([raysRT, ...bloom, veilRT]);
      raysRT = rt(AW >> 1, AH >> 1); bloom = [];
      for (let i = 0; i < NB; i++) bloom.push(rt(max(1, AW >> (i + 1)), max(1, AH >> (i + 1))));
      veilRT = rt(max(1, AW >> 3), max(1, AH >> 3)); // (the menu's veil: one bloom level of its own, bloom[2]'s size at most)
      st.AW = AW; st.AH = AH;
    }
    if (newSize || !sceneRT || sceneRT.samples !== st.aa) makeScene(AW, AH, st.aa);
    st.W = w; st.H = h;
    if (newSize || canvas.width !== AW || canvas.height !== AH) renderer.setSize(AW, AH, false);
    sceneRT.viewport.set(0, 0, w, h); raysRT.viewport.set(0, 0, max(1, w >> 1), max(1, h >> 1));
    for (let i = 0; i < NB; i++) bloom[i].viewport.set(0, 0, max(1, w >> (i + 1)), max(1, h >> (i + 1)));
    corner(sceneRT, mPost.uniforms.uSS.value); corner(raysRT, mPost.uniforms.uSR.value); corner(bloom[0], mPost.uniforms.uSB.value);
    corner(sceneRT, mRays.uniforms.uDS.value);
    G.uRes.value.set(w, h, 1 / w, 1 / h);
    return true;
  }

  // ---- the rung's settings, and the governor that picks it
  const look = Q.look; // a level chosen under Options: its own MSAA, shaft steps and bloom
  function apply(r) {
    const R = RUNGS[r]; st.rung = r;
    st.px = R.px; st.pix = max(PIXMIN, st.top * R.px); st.det = R.det; st.water = R.water;
    st.aa = look ? look.aa : min(Q.AA, R.aa); st.rays = min(Q.RAYN, look ? look.rays : R.rays); st.nb = min(NB, look ? look.bloom : R.bloom);
    mRays.uniforms.uN.value = st.rays; G.uDet.value = st.det;
    mRays.uniforms.uWL.value = !look && r >= 6 ? Math.log2(Q.WATER / 256) : 0;
    if (sceneRT) resize();
  }
  // what Auto learnt on this device, kept for the next visit (a step lighter scenery when it lived on the lowest rungs)
  let saveT = 0;
  const remember = () => {
    if (!Q.auto || gov.pinned) return; clearTimeout(saveT);
    saveT = setTimeout(() => {
      const m = Object.assign({}, gov.mem); if (gov.key) m[gov.key] = gov.rung;
      const v = Object.values(m), mean = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
      const t = Q.tier < 2 && v.length >= 2 && mean >= 8 ? Q.tier + 1 : Q.learnt && Q.learnt.t >= 0 ? Q.learnt.t : Q.tier;
      Q.keep('auto.v1', JSON.stringify({ g: Q.gpu, t, r: m, c: gov.ceil }));
    }, 1500);
  };
  const gov = createGovernor({ start: Q.start, pin: Q.pin, learnt: Q.auto ? Q.learnt : null, onRung: (r) => { apply(r); remember(); } });
  apply(gov.rung);
  const log = createFrameLog();

  // the GPU's own clock (EXT_disjoint_timer_query_webgl2: Chromium on computers), one query a frame, read a few
  // frames later; -1 where there is none. It counts the GPU's whole timeline, so a GPU shared with other programs reads
  // longer; the governor stops believing it if it reads over the step while frames come on time.
  const tq = { ext: renderer.extensions.has('EXT_disjoint_timer_query_webgl2') ? renderer.extensions.get('EXT_disjoint_timer_query_webgl2') : null, free: [], busy: [], cur: null, ms: -1 };
  const tqBegin = () => { if (!tq.ext || tq.cur) return; tq.cur = tq.free.pop() || gl.createQuery(); gl.beginQuery(tq.ext.TIME_ELAPSED_EXT, tq.cur); };
  const tqEnd = () => {
    if (!tq.cur) return; gl.endQuery(tq.ext.TIME_ELAPSED_EXT); tq.busy.push(tq.cur); tq.cur = null;
    while (tq.busy.length) {
      const q = tq.busy[0]; if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      tq.busy.shift(); const ns = gl.getQueryParameter(q, gl.QUERY_RESULT); tq.free.push(q);
      if (!gl.getParameter(tq.ext.GPU_DISJOINT_EXT)) tq.ms = ns / 1e6;
    }
    if (tq.busy.length > 6) { tq.free.push(...tq.busy); tq.busy.length = 0; } // results that never come: start again
  };
  let programsSeen = 0, builtNow = false, playT = 0;

  // Told every drawn frame by the game's loop. step: the interval the frame was meant to take (the refresh, or the
  // cap's step); 0 when unknown (60 a second is assumed). fast: the menu stands (its blurred picture is not judged).
  // A frame that built a shader program is a hitch, never load.
  function adapt(dtr, fast, step = 0) {
    if (step > 0) { st.step = step; }
    if (!fast) log.add(playT += min(dtr, 1000), dtr); // (on the clock of play: the report's last minute is the last minute played)
    if (st.fixed || dtr >= 1e3) return;
    if (fast !== dynFast) { dynFast = fast; gov.phase(); }
    if (fast) return;
    gov.frame(dtr, step || 1000 / 60, tq.ms, builtNow);
    G.uDet.value = st.det;
  }
  // the place being drawn (sea, sky, space, storm...): each keeps its own rung
  const place = (key) => { if (key !== gov.key) { gov.place(key); remember(); } };
  // for the report and the stats line
  function quality() {
    return { auto: Q.auto, level: Q.auto ? 'Auto' : ['High', 'Medium', 'Low'][TI], rung: st.rung, rungs: RUNGS.length, tier: TI, W: st.W, H: st.H, DW: st.DW, DH: st.DH, aa: st.aa, rays: st.rays, nb: st.nb, det: st.det,
      gpuMs: tq.ext ? tq.ms : -1, clock: gov.clockTrusted, place: gov.key, moves: gov.moves, pinned: gov.pinned, cpuBound: gov.cpuBound, step: st.step, frames: (ms) => log.stats(playT, ms, st.step) };
  }

  const fx = { veil: 0, water: true, exposure: 0.62, rays: 1, raysAmt: 0.8, /* sea pass: brighter shafts */ blur: 0, blurX: 0.5, blurY: 0.5, rush: 0, flash: 0, bloom: 1, vignette: 0.55, tint: mPost.uniforms.uTint.value, lift: mPost.uniforms.uLift, sat: mPost.uniforms.uSat };
  const v3 = new THREE.Vector3();

  // one frame: water texture, the scene into the HDR target, then the post chain to the canvas
  let waterN = 0;
  function frame(scene, camera) {
    renderer.info.reset();
    if (warmRoots.length && (++warmN % 12) === 0) for (const r of warmRoots) warmScan(r);
    if (warmQ.length && warmN >= warmAt) warmStep(scene, camera);
    tqBegin();
    try { draw(scene, camera); } finally { tqEnd(); }
    const np = renderer.info.programs ? renderer.info.programs.length : 0; builtNow = np > programsSeen; programsSeen = np;
  }
  function draw(scene, camera) {
    // the animated water texture (512 px, 5 caustic loops + 10 waves a texel, then its mipmaps): every other frame is
    // enough for its slow drift (every 3rd or 4th on the lightest rungs), and none while the sea is not drawn
    if (fx.water && (waterN++ % st.water) === 0) pass(mWater, waterRT);
    renderer.setRenderTarget(sceneRT);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);
    const under = camera.position.y < 0 && fx.rays > 0;
    if (under) {
      const u = mRays.uniforms, e = camera.matrixWorld.elements, th = Math.tan(camera.fov * Math.PI / 360);
      u.tDepth.value = sceneRT.depthTexture;
      u.uCR.value.set(e[0], e[1], e[2]).multiplyScalar(th * camera.aspect);
      u.uCU.value.set(e[4], e[5], e[6]).multiplyScalar(th);
      u.uCF.value.set(-e[8], -e[9], -e[10]);
      u.uNF.value.set(camera.near, camera.far);
      u.uRays.value = fx.raysAmt;
      pass(mRays, raysRT);
    }
    // bloom: scene -> b0 -> ... -> bN ; up: bN -> bN-1 (additive) ... -> b0 (the rung may use fewer levels)
    const nb = st.nb;
    for (let i = 0; i < nb; i++) {
      const src = i ? bloom[i - 1] : sceneRT, m = i ? mDown : mDown0;
      m.uniforms.t.value = src.texture; m.uniforms.e.value.set(0.5 / bloom[i].width, 0.5 / bloom[i].height); corner(src, m.uniforms.s.value);
      pass(m, bloom[i]);
    }
    // the veil's level, taken before the up passes add the coarser ones into it: k picked so that the blur matches
    // CSS's blur(.9vmax) at the old scale(1.06) (a standard deviation of 0.95 % of the picture's longer side), the rest
    // made up by the tent in F_POST
    let vk = 0, vr = 0;
    if (fx.veil > 0) {
      const sg = 0.0095 * max(st.W, st.H); vk = min(max(Math.floor(Math.log2(sg)) - 1, 2), nb - 1);
      const tx = 2 ** (vk + 1), sk = 1.27 * 2 ** vk; vr = sqrt(max(sg * sg - sk * sk, 0)) / (0.71 * tx); // (a 3 x 3 tent of reach r: a standard deviation of 0.71 r)
      const b = bloom[vk]; veilRT.viewport.set(0, 0, b.viewport.z, b.viewport.w);
      mDown.uniforms.t.value = bloom[vk - 1].texture; mDown.uniforms.e.value.set(0.5 / b.width, 0.5 / b.height); corner(bloom[vk - 1], mDown.uniforms.s.value);
      pass(mDown, veilRT);
    }
    for (let i = nb - 1; i > 0; i--) {
      mUp.uniforms.t.value = bloom[i].texture; mUp.uniforms.e.value.set(0.75 / bloom[i].width, 0.75 / bloom[i].height); corner(bloom[i], mUp.uniforms.s.value);
      pass(mUp, bloom[i - 1]);
    }
    const p = mPost.uniforms;
    p.tS.value = sceneRT.texture; p.tR.value = raysRT.texture; p.tB.value = bloom[0].texture;
    p.uFx.value.set(fx.exposure, under ? 1 : 0, fx.blur, fx.flash);
    p.uFx2.value.set(fx.blurX, fx.blurY, fx.bloom, fx.vignette);
    p.uRush.value.set(fx.rush, (performance.now() * 0.001) % 600, st.W / max(st.H, 1));
    p.tV.value = veilRT.texture; corner(veilRT, p.uSV.value); p.uVeil.value.set(fx.veil, VEILGAIN, vr / veilRT.width, vr / veilRT.height);
    pass(mPost, null);
  }
  // the picture just drawn, smaller, read back without stopping the game (the postcard): its last pass drawn again into a
  // corner of the canvas at most maxW wide, read into a pixel buffer behind a fence and fetched once the GPU is done,
  // then the whole canvas drawn again. Read at once, the whole canvas cost Firefox 50 to 90 ms on a fast Mac (22 ms a
  // million pixels, even with the GPU idle), and every engine waited there for the frame to finish. Call it straight
  // after frame(). Returns { w, h, ready }: ready resolves to the pixels, rows from the bottom up.
  const grabVp = new THREE.Vector4();
  function grab(maxW) {
    const g = renderer.getContext(), s = min(1, maxW / canvas.width), w = max(2, round(canvas.width * s)), h = max(2, round(canvas.height * s));
    renderer.getViewport(grabVp); renderer.setViewport(0, 0, w, h); pass(mPost, null);
    const buf = g.createBuffer(); g.bindBuffer(g.PIXEL_PACK_BUFFER, buf); g.bufferData(g.PIXEL_PACK_BUFFER, w * h * 4, g.STREAM_READ);
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, 0); g.bindBuffer(g.PIXEL_PACK_BUFFER, null);
    renderer.setViewport(grabVp); pass(mPost, null);
    const sync = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush();
    const ready = new Promise((ok, no) => {
      const t0 = performance.now(), end = () => { g.deleteSync(sync); g.deleteBuffer(buf); };
      const poll = () => {
        const r = g.isContextLost() ? g.WAIT_FAILED : g.clientWaitSync(sync, 0, 0);
        if (r === g.TIMEOUT_EXPIRED && performance.now() - t0 < 3000) { setTimeout(poll, 4); return; }
        if (r !== g.ALREADY_SIGNALED && r !== g.CONDITION_SATISFIED) { end(); no(new Error('no picture')); return; }
        const data = new Uint8Array(w * h * 4); g.bindBuffer(g.PIXEL_PACK_BUFFER, buf); g.getBufferSubData(g.PIXEL_PACK_BUFFER, 0, data); g.bindBuffer(g.PIXEL_PACK_BUFFER, null); end(); ok(data);
      };
      setTimeout(poll, 4);
    });
    return { w, h, ready };
  }
  // a plain pass-through frame for a scene that draws straight to the canvas (the petting room)
  function toScreen() { renderer.setRenderTarget(null); }

  resize();
  function warmSamples(scene, camera, all) {
    if (look) return; // (a level chosen under Options keeps its MSAA)
    samplesWarm.add(st.aa);
    const want = new Set();
    for (let i = all ? 0 : max(0, st.rung - 2); i <= min(RUNGS.length - 1, st.rung + 2); i++) want.add(min(Q.AA, RUNGS[i].aa));
    for (const aa of want) {
      if (samplesWarm.has(aa)) continue;
      samplesWarm.add(aa);
      const d = new THREE.DepthTexture(64, 64); d.type = THREE.UnsignedIntType; d.minFilter = d.magFilter = THREE.NearestFilter;
      const t = rt(64, 64, { depthBuffer: true, depthTexture: d, samples: aa });
      renderer.setRenderTarget(t); renderer.setClearColor(0x000000, 1); renderer.clear(true, true, false); renderer.render(scene, camera);
      renderer.setRenderTarget(null); dropTargets([t]);
    }
  }
  const warmQ = [];   // [{ o: a mesh, m: its materials, k: 0 queued / 1 compiled }]
  const WARM = 31;    // (a camera layer of their own: the warm draw is the real scene's, so its lights, and so the programs, are the same)
  let warmT = null, warmN = 0, warmAt = 0;
  const warmRoots = [], warmSeen = new WeakSet();
  // root: a group made in mid-game. Its meshes are queued now, and the group is looked through 5 times a second for
  // meshes made later (the lake's life is made within 20 km of it and shown within 9: they are warmed in between)
  function warmLater(root) { if (!warmRoots.includes(root)) warmRoots.push(root); warmAt = warmN + 30; warmScan(root); }   // (it starts half a second later: not on the frames that made the group)
  function warmScan(root) {
    root.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine) || !o.material) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      if (ms.every((m) => warmSeen.has(m) || renderer.properties.get(m).currentProgram)) return;
      ms.forEach((m) => warmSeen.add(m)); warmQ.push({ o, m: ms, k: 0, f: 0 });
    });
  }
  const isReady = (m) => { const pr = renderer.properties.get(m).currentProgram; return !pr || pr.isReady(); };
  function warmStep(scene, camera) {
    const was = renderer.getRenderTarget(), np = renderer.info.programs.length;
    // one compile a frame, for the scene's target (its formats and colour space are part of a program's key; in Firefox,
    // which has no parallel compile, 3 a frame made the lake's opening frame 16 ms longer)
    const w0 = warmQ.find((w) => !w.k);
    if (w0) { renderer.setRenderTarget(sceneRT); try { renderer.compile(w0.o, camera, scene); } catch (e) { console.warn('warm', e); } w0.k = 1; w0.f = warmN; }
    // then one draw a frame, at least 3 frames after its compile and once its programs are linked, at each MSAA level in
    // use: the scene drawn through a camera that sees only it (and the lights), into a small target with the scene's formats
    const ready = []; for (const w of warmQ) { if (w.k && warmN - w.f >= 3 && w.m.every(isReady)) { ready.push(w); break; } }
    if (ready.length) {
      const undo = [], set = (o, k, v) => { if (o[k] !== v) { undo.push([o, k, o[k]]); o[k] = v; } };
      const lay = [];
      scene.traverse((o) => { if (o.isLight) { lay.push([o, o.layers.mask]); o.layers.enable(WARM); } });
      for (const w of ready) {
        const o = w.o, g = o.geometry;
        for (let p = o; p; p = p.parent) set(p, 'visible', true);
        set(o, 'frustumCulled', false); lay.push([o, o.layers.mask]); o.layers.enable(WARM);
        if (g && g.isInstancedBufferGeometry && g.instanceCount === 0) set(g, 'instanceCount', 1);
        if (g && g.drawRange && g.drawRange.count === 0) set(g.drawRange, 'count', Infinity);
        if (o.isInstancedMesh && o.count === 0) set(o, 'count', 1);
      }
      const cm = camera.layers.mask; camera.layers.set(WARM);
      if (!warmT) warmT = {};
      try {
        for (const aa of samplesWarm) {
          let t = warmT[aa];
          if (!t) { const d = new THREE.DepthTexture(16, 16); d.type = THREE.UnsignedIntType; d.minFilter = d.magFilter = THREE.NearestFilter; t = warmT[aa] = rt(16, 16, { depthBuffer: true, depthTexture: d, samples: aa }); }
          renderer.setRenderTarget(t); renderer.render(scene, camera);
        }
      } catch (e) { console.warn('warm', e); }
      camera.layers.mask = cm;
      for (let i = undo.length - 1; i >= 0; i--) { const [o, k, v] = undo[i]; o[k] = v; }
      for (const [o, m] of lay) o.layers.mask = m;
      for (const w of ready) warmQ.splice(warmQ.indexOf(w), 1);
      if (!warmQ.length) { for (const k in warmT) dropTargets([warmT[k]]); warmT = null; }
    }
    renderer.setRenderTarget(was);
    st.warmBuilt = (st.warmBuilt || 0) + renderer.info.programs.length - np;   // (for the tests: programs built here, not in view)
  }
  return { renderer, gl, st, fx, resize, adapt, place, quality, frame, grab, warmSamples, warmLater, toScreen, pass, mat, rt, v3 };
}
