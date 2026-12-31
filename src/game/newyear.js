import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';

export const NY = { api: null };
const NL = 4;   // the bursts that light the duck at once

// ---- the stars of the bursts
const V_STAR = /* glsl */`
${GLSL_COMMON}
in vec4 iA; // where it was thrown from, when (the show's clock)
in vec4 iB; // its velocity, its life (s)
in vec4 iC; // its colour (linear, bright), its kind + a seed (the fraction)
uniform float uFt; uniform vec4 uFwS; // x brightness, y smallest width (pixels)
out vec3 vC; out vec2 vQ; out float vH;
// by kind: drag (1/s), fall speed at the end (m/s), trail (s). 0 star, 1 willow, 2 glitter, 3 rocket, 4 shape (hangs
// in its picture), 5 comet (the palm's arms)
void kinds(float kd, out float k, out float g, out float tr) {
  if (kd < .5) { k = 1.6; g = 3.2; tr = .12; }
  else if (kd < 1.5) { k = 2.1; g = 7.; tr = .7; }
  else if (kd < 2.5) { k = 1.8; g = 2.6; tr = .07; }
  else if (kd < 3.5) { k = 0.; g = 0.; tr = .3; }
  else if (kd < 4.5) { k = 3.4; g = 1.; tr = .05; }
  else { k = 1.1; g = 5.5; tr = .4; }
}
vec3 at(vec3 p0, vec3 v0, float k, float g, float a) {
  float e = k > 0. ? (1. - exp(-k * a)) / k : a;
  return p0 + v0 * e - vec3(0., g * (a - e), 0.);
}
void main() {
  float a = uFt - iA.w, life = iB.w, kd = floor(iC.w), sd = fract(iC.w);
  vQ = position.xy; vC = vec3(0.); vH = 0.;
  if (a < 0. || a > life) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float k, g, tr; kinds(kd, k, g, tr);
  vec3 H = at(iA.xyz, iB.xyz, k, g, a), T = at(iA.xyz, iB.xyz, k, g, max(a - tr, 0.));
  float u = a / life;
  // a soft swell over the first tenth of a second (no flash), then the stars burn down and cool to orange
  float b = ss(0., .12, a) * (1. - ss(.5, 1., u));
  if (kd > 1.5 && kd < 2.5) b *= mix(1., step(.5, fract(uFt * 6.1 + sd * 13.)) * 1.7, ss(.4, .6, u)); // glitter crackles at the end
  if (kd > 2.5 && kd < 3.5) b = ss(0., .2, a) * (1. - ss(.85, 1., u)) * .55;                          // a rocket's spark
  if (kd > 3.5 && kd < 4.5) b = ss(0., .15, a) * (1. - ss(.62, 1., u));                               // a picture holds longer
  vec3 cool = mix(vec3(1.), vec3(1., .5, .22), ss(.4, 1., u) * (kd > .5 && kd < 1.5 ? .25 : .85));
  float yr = kd > 3.5 && kd < 4.5 && abs(sd - .5) < .002 ? 1. : 0.;   // the year: wider, brighter strokes that keep their gold
  if (yr > 0.) cool = mix(vec3(1.), cool, .3);
  vC = iC.rgb * b * cool * uFwS.x * (1. + .7 * yr);
  vec4 h = viewMatrix * vec4(bend(H), 1.), t = viewMatrix * vec4(bend(T), 1.);
  if (h.z > -.5) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float px = 2. * (-h.z) / (uRes.y * projectionMatrix[1][1]);        // metres per pixel there
  float w0 = (kd > 2.5 && kd < 3.5 ? .45 : .9) * (1. - .35 * u) * (1. + 1.3 * yr), w = max(w0, uFwS.y * (1. + yr) * px);
  vC *= min(1., w0 / w * 2.2);                                          // (far away: thin, a little dimmer)
  vec2 d = h.xy - t.xy; float L = length(d); vec2 dir = L > 1e-4 ? d / L : vec2(0., 1.), side = vec2(dir.y, -dir.x); // (side, dir) keeps the quad's winding: it faces the camera
  vH = position.y * .5 + .5;
  vec3 p = mix(t.xyz, h.xyz, vH);
  p.xy += side * w * position.x + dir * w * position.y;
  gl_Position = projectionMatrix * vec4(p, 1.);
}`;
const F_STAR = /* glsl */`
precision highp float;
layout(location = 0) out highp vec4 fragColor;
in vec3 vC; in vec2 vQ; in float vH;
void main() {
  float r = abs(vQ.x), a = (1. - r * r) * (.12 + .88 * vH * vH * vH) + exp(-r * r * 3.) * smoothstep(.8, 1., vH) * 1.2; // (a brighter head)
  fragColor = vec4(vC * a, 0.);
}`;

// ---- the sky lanterns
const V_LANT = /* glsl */`
${GLSL_COMMON}
in vec4 iL; // x, z, the ground under it, a seed
uniform float uFt; uniform vec4 uLk; // x amount, y how high they go (m), z brightness, w smallest size (pixels)
out vec2 vQ; out float vA;
void main() {
  float sd = iL.w, sp = .8 + 1.3 * hs(sd * 3.1), Hm = uLk.y;
  float y = mod(uFt * sp + sd * 997., Hm);
  vec3 c = vec3(iL.x + sin(uFt * .31 + sd * 40.) * 2.2, iL.z + 1.5 + y, iL.y + cos(uFt * .27 + sd * 23.) * 2.2);
  vA = ss(0., 14., y) * (1. - ss(.72 * Hm, Hm, y)) * uLk.x * step(.15, hs(sd * 7.7));
  vQ = position.xy;
  vec4 v = viewMatrix * vec4(bend(c), 1.);
  if (vA <= 0. || v.z > -1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float px = 2. * (-v.z) / (uRes.y * projectionMatrix[1][1]), s = max(2.6, uLk.w * px);
  vA *= min(1., 2.6 / s * 2.5);
  v.xy += position.xy * s;
  gl_Position = projectionMatrix * v;
}`;
const F_LANT = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
uniform vec4 uLk;
in vec2 vQ; in float vA;
void main() {
  // a paper lantern: a warm body, brightest at the flame near its bottom, in a soft halo
  vec2 q = vQ * vec2(1., 1.); float r2 = dot(q, q);
  float body = ss(.30, .24, abs(q.x) + q.y * .06) * ss(.40, .32, abs(q.y + .02));
  float flame = exp(-dot(q - vec2(0., -.22), q - vec2(0., -.22)) * 60.);
  float halo = exp(-r2 * 7.) * .22;
  vec3 c = (vec3(1.7, .78, .26) * body * (.55 + .7 * ss(.35, -.3, q.y)) + vec3(2.6, 1.6, .7) * flame + vec3(1., .45, .14) * halo) * 3.;
  fragColor = vec4(c * vA * uLk.z, 0.);
}`;

// colours of the stars: linear and bright (the bloom makes them glow)
const COL = Object.fromEntries(Object.entries({
  red: [3.2, .38, .26], orange: [3.2, 1.2, .25], gold: [3.0, 1.85, .62], green: [.55, 3.0, .85], blue: [.55, .95, 3.6],
  violet: [2.2, .65, 3.3], white: [2.7, 2.8, 3.0], pink: [3.1, .9, 2.0], cyan: [.5, 2.6, 3.2], lime: [1.7, 3.0, .5],
}).map(([k, c]) => [k, c.map((x) => x * 1.5)]));
const NAMES = Object.keys(COL);
// a duck seen from the side, facing right, as an outline (and its eye): the shape of the Duck shell
const DUCK = [[1.35, .95], [1.0, .82], [.85, .66], [.96, .36], [.9, 0], [.7, -.3], [.3, -.46], [-.3, -.46], [-.8, -.3], [-1.1, 0], [-1.32, .36],
  [-.95, .26], [-.5, .36], [.1, .42], [.36, .56], [.3, .86], [.48, 1.14], [.76, 1.2], [.96, 1.1], [1.06, 1.0], [1.35, .95]];
// digits as seven strokes (the year of the finale): a top, b top right, c bottom right, d bottom, e bottom left,
// f top left, g middle; a digit is 0.6 wide and 1 high
const SEG = { a: [0, 1, .6, 1], b: [.6, 1, .6, .5], c: [.6, .5, .6, 0], d: [0, 0, .6, 0], e: [0, 0, 0, .5], f: [0, .5, 0, 1], g: [0, .5, .6, .5] };
const DIG = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];

export function createNewYear(ctx) {
  const { scene, Q, camera, P, audio, toast, terrain, land, save, store, quest, isMenu, force } = ctx;
  const reduce = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const tier = Q.tier | 0;
  let rs = 20261231;
  const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pick = (a) => a[Math.floor(rnd() * a.length)];

  // ---- the stars: one instanced quad each, 12 floats
  const NS = tier > 1 ? 3072 : tier > 0 ? 4608 : 6144;
  const sgeo = new THREE.InstancedBufferGeometry();
  sgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); sgeo.setIndex([0, 1, 2, 0, 2, 3]);
  const sbuf = new THREE.InstancedInterleavedBuffer(new Float32Array(NS * 12), 12); sbuf.setUsage(THREE.DynamicDrawUsage);
  sgeo.setAttribute('iA', new THREE.InterleavedBufferAttribute(sbuf, 4, 0));
  sgeo.setAttribute('iB', new THREE.InterleavedBufferAttribute(sbuf, 4, 4));
  sgeo.setAttribute('iC', new THREE.InterleavedBufferAttribute(sbuf, 4, 8));
  sgeo.instanceCount = NS; sgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const ADD = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation };
  const uFt = { value: 0 }, uFwS = { value: new THREE.Vector4(1, 1.4, 0, 0) };
  const stars = new THREE.Mesh(sgeo, worldMaterial({ vert: V_STAR, frag: F_STAR, uniforms: { uFt, uFwS }, ...ADD }));
  stars.frustumCulled = false; stars.renderOrder = 40; stars.visible = false; scene.add(stars);
  const sa = sbuf.array;
  for (let i = 0; i < NS; i++) { sa[i * 12 + 3] = -1e9; sa[i * 12 + 7] = 0; } // (all dead)
  let sNext = 0, dLo = NS, dHi = -1;

  // ---- the lanterns: a grid of LN x LN cells of LC metres round the camera
  const LN = tier > 1 ? 20 : 28, LC = 42;
  const lgeo = new THREE.InstancedBufferGeometry();
  lgeo.setAttribute('position', sgeo.getAttribute('position')); lgeo.setIndex([0, 1, 2, 0, 2, 3]);
  const lbuf = new THREE.InstancedBufferAttribute(new Float32Array(LN * LN * 4), 4); lbuf.setUsage(THREE.DynamicDrawUsage);
  lgeo.setAttribute('iL', lbuf); lgeo.instanceCount = LN * LN; lgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uLk = { value: new THREE.Vector4(0, 560, 1, 2.2) };
  const lanterns = new THREE.Mesh(lgeo, worldMaterial({ vert: V_LANT, frag: F_LANT, uniforms: { uFt, uLk }, ...ADD }));
  lanterns.frustumCulled = false; lanterns.renderOrder = 39; lanterns.visible = false; scene.add(lanterns);
  const lcell = new Int32Array(LN * LN * 2).fill(1 << 30);
  const ih = (x, z) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function lanternGrid() {
    const cx = Math.floor(camera.position.x / LC), cz = Math.floor(camera.position.z / LC), h = LN >> 1, a = lbuf.array;
    let changed = false;
    for (let i = cx - h; i < cx - h + LN; i++) for (let j = cz - h; j < cz - h + LN; j++) {
      const s = (((i % LN) + LN) % LN) * LN + (((j % LN) + LN) % LN);
      if (lcell[s * 2] === i && lcell[s * 2 + 1] === j) continue;
      lcell[s * 2] = i; lcell[s * 2 + 1] = j; changed = true;
      const x = (i + 0.15 + 0.7 * ih(i, j)) * LC, z = (j + 0.15 + 0.7 * ih(j + 77, i - 31)) * LC;
      a[s * 4] = x; a[s * 4 + 1] = z; a[s * 4 + 2] = Math.max(terrain(x, z), 0.3); a[s * 4 + 3] = ih(i * 3 + 1, j * 5 - 2);
    }
    if (changed) lbuf.needsUpdate = true;
  }

  // ---- the show's state. phase: 'off' (not yet), 'show', 'count' (the last 10 s), 'finale', 'after' (calming
  // down), 'done'
  const S = { armed: false, told: false, lift: 0, liftOn: 0, noLift: false, block: 0, blockT: 0, t: 0, nextShow: 0, nextFree: 0, phase: 'off', showT: 0, clock: 10, finT: 0, encore: 30, bursts: [], pending: [], launched: 0, shown: 0, year: 0, lastBoom: [], k: 0 };
  const v = new THREE.Vector3(), w = new THREE.Vector3(), camR = new THREE.Vector3(), camU = new THREE.Vector3(), camF = new THREE.Vector3();
  const SHOW_S = 24, AFTER_S = 110;   // the show before the countdown; the calming down after the finale

  function put(p, vel, t0, life, col, kind, seed) {
    const i = sNext; sNext = (sNext + 1) % NS; const o = i * 12;
    sa[o] = p.x; sa[o + 1] = p.y; sa[o + 2] = p.z; sa[o + 3] = t0;
    sa[o + 4] = vel.x; sa[o + 5] = vel.y; sa[o + 6] = vel.z; sa[o + 7] = life;
    sa[o + 8] = col[0]; sa[o + 9] = col[1]; sa[o + 10] = col[2]; sa[o + 11] = kind + Math.min(seed, 0.999);
    if (i < dLo) dLo = i; if (i > dHi) dHi = i;
  }
  const scaleCol = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

  // a burst at B (THREE.Vector3), now: its stars, its light, its sound
  function burst(B, kind, opt = {}) {
    const t0 = S.t, R = opt.R || 60, c1 = COL[opt.c1 || pick(NAMES)], c2 = COL[opt.c2 || pick(NAMES)];
    const many = (n) => Math.round(n * (tier > 1 ? 0.6 : tier > 0 ? 0.8 : 1) * (opt.n || 1));
    // a plane facing the camera, for the pictures
    camF.copy(B).sub(camera.position).normalize(); camR.crossVectors(camF, w.set(0, 1, 0)).normalize(); camU.crossVectors(camR, camF).normalize();
    let light = c1;
    if (kind === 'peony' || kind === 'glitter' || kind === 'chrys' || kind === 'willow') {
      const n = many(kind === 'willow' ? 150 : kind === 'glitter' ? 170 : 190), k = kind === 'willow' ? 2.1 : kind === 'glitter' ? 1.8 : 1.6;
      const kd = kind === 'willow' ? 1 : kind === 'glitter' ? 2 : 0, life = kind === 'willow' ? 4.2 : kind === 'glitter' ? 2.8 : 2.3;
      const ca = kind === 'willow' ? COL.gold : kind === 'glitter' ? COL.white : c1;
      light = ca;
      for (let i = 0; i < n; i++) {
        const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), ph = i * 2.39996 + rnd() * 0.3;
        v.set(Math.cos(ph) * r, y, Math.sin(ph) * r).multiplyScalar(R * k * (0.86 + 0.14 * rnd()));
        const inner = kind === 'chrys' && (i & 1);
        if (inner) v.multiplyScalar(0.55);
        put(B, v, t0, life * (0.85 + 0.3 * rnd()), inner ? c2 : ca, kd, rnd());
      }
    } else if (kind === 'ring') {
      const n = many(110), ax = w.set(rnd() - 0.5, 0.6 + rnd(), rnd() - 0.5).normalize().clone(), e1 = new THREE.Vector3().crossVectors(ax, camF).normalize(), e2 = new THREE.Vector3().crossVectors(ax, e1);
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; v.copy(e1).multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a)).multiplyScalar(R * 1.6); put(B, v, t0, 2.3, c1, 0, rnd()); }
      for (let i = 0; i < 24; i++) { v.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(R * 0.7); put(B, v, t0, 1.6, c2, 2, rnd()); }
    } else if (kind === 'heart' || kind === 'duck' || kind === 'year') {
      const pts = [];
      if (kind === 'heart') {
        const n = many(130);
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); pts.push([x / 17, y / 17 + 0.15]); }
      } else if (kind === 'duck') {
        let L = 0; const seg = [];
        for (let i = 1; i < DUCK.length; i++) { const l = Math.hypot(DUCK[i][0] - DUCK[i - 1][0], DUCK[i][1] - DUCK[i - 1][1]); seg.push(l); L += l; }
        const n = many(170);
        for (let i = 0; i < n; i++) {
          let d = i / n * L, s = 0; while (s < seg.length - 1 && d > seg[s]) { d -= seg[s]; s++; }
          const f = d / seg[s], a = DUCK[s], b = DUCK[s + 1]; pts.push([(a[0] + (b[0] - a[0]) * f) * 0.85, (a[1] + (b[1] - a[1]) * f - 0.35) * 0.85]);
        }
        for (let i = 0; i < 5; i++) pts.push([0.72 * 0.85 + (rnd() - 0.5) * 0.03, (0.95 - 0.35) * 0.85 + (rnd() - 0.5) * 0.03]);
      } else {
        const txt = String(opt.text || S.year), pitch = 0.95, x0 = -(txt.length * pitch - (pitch - 0.6)) / 2;
        for (let d = 0; d < txt.length; d++) for (const sg of DIG[+txt[d]] || '') {
          const [ax, ay, bx, by] = SEG[sg], n = Math.round(many(17) * (Math.hypot(bx - ax, by - ay) + 0.12));
          for (let m = 0; m <= n; m++) { const f = m / n; pts.push([x0 + d * pitch + ax + (bx - ax) * f + 0.08 * (ay + (by - ay) * f), ay + (by - ay) * f - 0.5]); } // (a slight slant)
        }
      }
      const col = kind === 'heart' ? COL[opt.c1 || 'pink'] : kind === 'duck' ? COL[opt.c1 || 'gold'] : COL.gold, k = 3.4, sz = R * (kind === 'year' ? 1.15 : 1.1);
      light = col;
      // the picture faces the camera, a little tilted back so it reads from below too
      for (const [x, y] of pts) { v.copy(camR).multiplyScalar(x * sz * k).addScaledVector(camU, y * sz * k); put(B, v, t0, (kind === 'year' ? 5.4 : 3.4) * (0.92 + 0.16 * rnd()), col, 4, kind === 'year' ? 0.5 : rnd()); }
      if (kind !== 'year') for (let i = 0; i < 30; i++) { v.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(R * 0.8); put(B, v, t0, 1.5, COL.white, 2, rnd()); }
    } else if (kind === 'palm') {
      const arms = 7, per = many(16);
      for (let a = 0; a < arms; a++) {
        const az = a / arms * Math.PI * 2 + rnd() * 0.3, el = 0.25 + rnd() * 0.5;
        const dir = w.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
        for (let i = 0; i < per; i++) { v.copy(dir).multiplyScalar(R * 1.1 * (0.35 + 0.65 * i / per)); put(B, v, t0, 2.8 - 0.8 * i / per, COL.gold, 5, rnd()); }
      }
      light = COL.gold;
    }
    // its light on the world
    const strength = (opt.light || 1) * (kind === 'year' ? 1.6 : 1);
    S.bursts.push({ x: B.x, y: B.y, z: B.z, t0, R: R * 3, c: light.map((x) => x / 1.5), s: strength });
    S.shown++; if (S.lastB !== undefined) S.minGap = Math.min(S.minGap ?? 99, t0 - S.lastB); S.lastB = t0;
    sound(B, kind, R);
  }

  // a rocket from L to a burst at B, bursting at time tb on the show's clock (it may already be on its way)
  function rocket(L, B, kind, tb, opt) {
    const T = Math.max(0.5, Math.min(2.4, opt.T || 1.8)), t0 = tb - T;
    v.copy(B).sub(L).multiplyScalar(1 / T);
    put(L, v, t0, T, COL.gold, 3, rnd());
    S.pending.push({ tb, B: B.clone(), kind, opt });
    S.launched++;
    if (t0 >= S.t - 0.05) launchSound(L);
  }
  // when may the next burst go: never within 0.34 s of another (0.6 s with reduced motion)
  function slot(want) { const gap = reduce() ? 0.6 : 0.38, tb = Math.max(want, S.nextFree); S.nextFree = tb + gap; return tb; }

  const DS = [15, 22, 30, 42, 60, 85, 120, 170, 240, 340, 480];
  function blockAt(yaw) {
    const c = camera.position, sx = Math.sin(yaw), sz = -Math.cos(yaw);
    let a = -1;
    for (const d of DS) {
      const x = c.x + sx * d, z = c.z + sz * d;
      a = Math.max(a, Math.atan2(Math.max(terrain(x, z), 0) + 4 - c.y, d));
    }
    if (land && land.skyline) a = Math.max(a, land.skyline(c.x, c.y, c.z, yaw, 0.3, 700));
    return a;
  }
  // a show burst somewhere in front of the camera, launched from the ground or the sea below it
  function showBurst(opt = {}) {
    // in the picture: a yaw within the view's width, a height in its upper half (the chase camera looks down a little)
    camF.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const vf = camera.fov * Math.PI / 360, c0 = Math.asin(Math.max(-1, Math.min(1, camF.y)));
    let off = (rnd() * 2 - 1) * (opt.spread ?? 0.8) * Math.min(1, camera.aspect) * 0.62;
    // (side: while the year is lit, out at the edges of the picture, clear of it; a picture too narrow keeps the year alone)
    if (opt.side) { const hh = Math.atan(Math.tan(vf) * camera.aspect); if (hh < 0.45) return; off = (rnd() < 0.5 ? -1 : 1) * hh * (0.62 + 0.3 * rnd()); }
    const yaw = Math.atan2(camF.x, -camF.z) + off;
    // in the view's upper part, and always over what hides the sky ahead (opt.half: a picture's half height, as an angle)
    let pitch = opt.ndc !== undefined ? c0 + Math.atan(opt.ndc * Math.tan(vf)) : c0 + vf * ((opt.lo ?? 0.05) + rnd() * (opt.hi ?? 0.7));
    const ground = P.pos.y - Math.max(terrain(P.pos.x, P.pos.z), 0) < 30;   // (on foot, swimming, in the boat: houses and trees round about)
    const need = S.block + (opt.half || 0) + 0.05, cap = opt.cap ?? 0.85, nNeed = Math.tan(need - c0) / Math.tan(vf);
    pitch = Math.max(pitch, need, ground ? (opt.elevG || 0.24) : (opt.elev || 0.12));
    // but in the picture: the year under the bar at the top of the screen (higher in it, to capHi, only to clear a roof)
    pitch = Math.min(pitch, c0 + Math.atan(Math.min(opt.capHi ?? cap, Math.max(cap, nNeed)) * Math.tan(vf)));
    const d = (opt.near || 260) + rnd() * (opt.far || 380);
    const x = camera.position.x + Math.sin(yaw) * d, z = camera.position.z - Math.cos(yaw) * d;
    const gy = Math.max(terrain(x, z), 0);
    const y = Math.min(Math.max(gy + (opt.minH || 40), camera.position.y + d * Math.tan(pitch)), gy + 900);
    const B = new THREE.Vector3(x, y, z), L = new THREE.Vector3(x + (rnd() - 0.5) * 30, gy + 1, z + (rnd() - 0.5) * 30);
    const kind = opt.kind || pick(['peony', 'peony', 'peony', 'chrys', 'chrys', 'willow', 'ring', 'glitter', 'palm', opt.hearts ? 'heart' : 'peony', opt.ducks ? 'duck' : 'chrys']);
    const T = opt.T || 1.3 + rnd() * 0.9, tb = slot(S.t + T);
    rocket(L, B, kind, tb, { T: tb - S.t, R: (opt.R || 55) * (0.8 + 0.45 * rnd()) * (d / 450) ** 0.5, ...opt.o });
  }
  // ---- sound: soft, low, late (the light comes at once, the sound at 343 m/s)
  let noise = null;
  function sfx() {
    const ac = audio.context && audio.context(), out = audio.out;
    if (!ac || !out || ac.state !== 'running' || audio.muted) return null;
    if (!noise) { const n = ac.sampleRate * 1.5 | 0; noise = ac.createBuffer(1, n, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; }
    return { ac, out };
  }
  function pan(B) { camR.set(1, 0, 0).applyQuaternion(camera.quaternion); v.copy(B).sub(camera.position); const d = v.length() || 1; return { d, p: Math.max(-0.8, Math.min(0.8, v.dot(camR) / d)) }; }
  function launchSound(L) {
    const a = sfx(); if (!a) return; const { d, p } = pan(L); if (d > 700) return;
    const { ac, out } = a, t = ac.currentTime + 0.02 + d / 343, g = ac.createGain(), f = ac.createBiquadFilter(), sp = ac.createStereoPanner(), src = ac.createBufferSource();
    src.buffer = noise; f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2200, t + 0.9);
    const k = 0.05 / (1 + d / 120); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(k, t + 0.12); g.gain.exponentialRampToValueAtTime(1e-4, t + 1.0);
    sp.pan.value = p; src.connect(f).connect(g).connect(sp).connect(out); src.start(t, Math.random() * 0.4, 1.05);
  }
  function sound(B, kind, R) {
    const a = sfx(); if (!a) return; const { d, p } = pan(B); if (d > 1600) return;
    const { ac, out } = a, t = ac.currentTime + 0.02 + d / 343;
    S.lastBoom = S.lastBoom.filter((x) => x > t - 0.6); if (S.lastBoom.length >= 3) return; S.lastBoom.push(t);
    const k = 0.2 * Math.min(1, R / 60) / (1 + d / 260), sp = ac.createStereoPanner(); sp.pan.value = p; sp.connect(out);
    // a low thump: a sine falling from 70 to 38 Hz, swelling in over 25 ms (no sharp edge)
    const o = ac.createOscillator(), og = ac.createGain();
    o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.45);
    og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(k, t + 0.025); og.gain.exponentialRampToValueAtTime(1e-4, t + 0.7);
    o.connect(og).connect(sp); o.start(t); o.stop(t + 0.75);
    // and its rumble: noise through a low filter (the farther, the lower)
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), ng = ac.createGain();
    n.buffer = noise; f.type = 'lowpass'; f.frequency.value = 700 / (1 + d / 400); f.Q.value = 0.5;
    ng.gain.setValueAtTime(0, t); ng.gain.linearRampToValueAtTime(k * 0.8, t + 0.03); ng.gain.exponentialRampToValueAtTime(1e-4, t + 1.3);
    n.connect(f).connect(ng).connect(sp); n.start(t, Math.random() * 0.1, 1.35);
    // glitter and willows: a soft crackle as the stars burn out
    if (kind === 'glitter' || kind === 'willow' || kind === 'palm') {
      const c = ac.createBufferSource(), cf = ac.createBiquadFilter(), cg = ac.createGain(), t1 = t + (kind === 'glitter' ? 1.2 : 1.6);
      c.buffer = noise; cf.type = 'highpass'; cf.frequency.value = 2500; cg.gain.setValueAtTime(0, t1);
      for (let i = 0; i < 16; i++) { const ti = t1 + i * 0.06 + Math.random() * 0.04; cg.gain.setValueAtTime(0, ti); cg.gain.linearRampToValueAtTime(0.012 / (1 + d / 260), ti + 0.004); cg.gain.linearRampToValueAtTime(0, ti + 0.02); }
      c.connect(cf).connect(cg).connect(sp); c.start(t1, 0, 1.3);
    }
  }


  // ---- what the player sees: the big numbers of the countdown, then "Happy New Year!"
  const css = document.createElement('style');
  css.textContent = `
#nyBig { position: absolute; left: 0; right: 0; top: 17%; text-align: center; white-space: nowrap; color: #fff3d6; font: 900 min(13vmin, 5.2em, 9.5vw)/1 system-ui, sans-serif; text-shadow: 0 0 .25em #ffb04a99, 0 .04em .1em #000a; pointer-events: none; z-index: 5; opacity: 0; transition: opacity .35s; font-variant-numeric: tabular-nums; }
#nyBig.on { opacity: .92; }
@media (max-aspect-ratio: 4/5) { #nyBig { top: 30%; } }
html.nybig #toast { visibility: hidden; }
html.nyhush #arrow, html.nyhush #arrowD, html.nyhush #rideOff { opacity: 0 !important; }
body:not(.g) #nyBig, body.scene #nyBig { display: none; }
`;
  document.head.appendChild(css);
  const bigEl = document.createElement('div'); bigEl.id = 'nyBig'; document.body.appendChild(bigEl);
  function showBig() {
    const big = !S.onEarth ? '' : S.phase === 'count' && S.clock > 0 ? String(Math.ceil(S.clock)) : S.phase === 'finale' && S.finT < 3.4 ? 'Happy New Year!' : '';
    if (bigEl.textContent !== big && big) bigEl.textContent = big;
    // (no toast under the big words, nor over the year that follows them: nybig holds through the hush, see update;
    // on <html>: the game sets the body's classes whole)
    bigEl.classList.toggle('on', !!big); document.documentElement.classList.toggle('nybig', !!big || S.hush);
  }

  // ---- when: the New Year on the player's own calendar, once per saved game and New Year
  const yearOf = () => { const d = new Date(); return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear(); };
  const inWindow = () => { const d = new Date(), m = d.getMonth(), day = d.getDate(); return (m === 11 && day === 31) || (m === 0 && day <= 2); };
  const due = () => force || (inWindow() && save.ny !== yearOf());
  function start() {
    if (S.phase !== 'off' && S.phase !== 'done') return;
    S.phase = 'show'; S.showT = 0; S.finT = 0; S.year = yearOf(); S.nextShow = S.t + 0.3;
    if (!force) { save.ny = S.year; store(save); }
    for (let i = 0; i < 4; i++) setTimeout(() => showBurst({ R: 62 }), 300 + i * 480);
    setTimeout(() => toast("New Year's Eve", 'Fireworks for your first night · Happy New Year!', 4600), 600);
  }
  function midnight() { S.phase = 'finale'; S.finT = 0; S.fin = { next: 0.1, step: 0 }; }

  // ---- once a frame (not while paused)
  const lit = [];
  function update(dt, away, env, night) {
    S.t += dt; uFt.value = S.t;
    const rm = reduce(), alt = env ? env.alt || 0 : camera.position.y, under = camera.position.y < 0;
    const onEarth = !away && alt < 4000;
    // the first night on the Earth: the show starts round the duck (not behind the title). A new game spends its first
    // minutes on the sea floor: a night that falls there is told about, and the show starts when the duck comes up
    if (S.phase === 'off' && onEarth && !isMenu() && due()) {
      if (night > 0.6) S.armed = true;
      if (S.armed && !under && night > 0.15) start();
      else if (S.armed && under && !S.told) { S.told = true; toast("New Year's Eve", 'There are fireworks tonight above the sea', 4200); }
    }
    if (S.phase === 'off') return;
    uFwS.value.x = rm ? 0.62 : 1; uFwS.value.y = 1.4;
    // the lanterns rise with the show and fade away after it
    const want = S.phase === 'done' || (S.phase === 'after' && S.finT > AFTER_S - 12) ? 0 : 1;
    S.k += (want - S.k) * Math.min(1, dt / 4);
    stars.visible = !away; lanterns.visible = onEarth && !under && S.k > 0.01;
    uLk.value.x = onEarth ? S.k * (1 - Math.min(1, Math.max(0, (alt - 2500) / 1500))) : 0; uLk.value.z = rm ? 0.75 : 1;
    if (lanterns.visible) lanternGrid();
    // the bursts whose rockets have arrived
    for (let i = S.pending.length - 1; i >= 0; i--) { const q = S.pending[i]; if (S.t >= q.tb) { S.pending.splice(i, 1); if (!away) burst(q.B, q.kind, q.opt); } }
    // the clock of the show: the show waits while the duck is away from the Earth; once the countdown has begun it runs on
    // wherever the duck goes (midnight does not wait), and its words and hush stay on the Earth (below)
    S.onEarth = onEarth;
    if (S.phase === 'show') { if (onEarth) { S.showT += dt; if (S.showT >= SHOW_S) { S.phase = 'count'; S.clock = 10; } } }
    else if (S.phase === 'count') { S.clock -= dt; if (S.clock <= 0) midnight(); }
    else if (S.phase === 'finale' || S.phase === 'after') S.finT += dt;
    if (S.phase === 'after' && S.finT > AFTER_S) S.phase = 'done';
    // the camera looks up a little while the show is on (on foot it shows little sky): only the view, never the duck;
    // it eases away while the duck goes fast, and for good if the player brings the camera back behind (the eye)
    { const X = P.cam && P.cam.fx;
      if (X) {
        if (S.liftOn > 0.05 && Math.abs(X.pitch) < 0.01) { S.noLift = true; S.liftOn = 0; S.lift = 0; }
        const on = !S.noLift && onEarth && !under && P.speed < 4 && (S.phase === 'show' || S.phase === 'count' || S.phase === 'finale' || (S.phase === 'after' && S.finT < 20));
        if ((S.blockT -= dt) <= 0) { S.blockT = 0.5; camF.set(0, 0, -1).applyQuaternion(camera.quaternion); S.block = blockAt(Math.atan2(camF.x, -camF.z)); }
        const air = P.mode === 'fly' || P.mode === 'jet', fin = S.phase === 'count' || S.phase === 'finale' || S.phase === 'after';
        const tgt = on ? (air ? 0.14 : fin ? 0.44 : 0.3) + Math.min(0.26, Math.max(0, S.block - 0.12)) : 0;
        S.lift += (tgt - S.lift) * Math.min(1, dt * 0.8);
        if (Math.abs(S.lift - S.liftOn) > 1e-4) { X.pitch += S.lift - S.liftOn; S.liftOn = S.lift; }
      } }
    const k = rm ? 0.55 : 1;
    {
      if (S.phase === 'finale') {
        const f = S.fin;
        if (S.finT >= f.next) {
          const st = f.step++;
          if (onEarth) {
          // (the year once "Happy New Year!" has gone: launched at 2.5 s, it bursts at 4.0 s and shines until about 9.4 s,
          // alone in the middle of the picture: only small bursts at its edges meanwhile; the duck and the hearts after it)
          if (st === 7) showBurst({ kind: 'year', near: 520, far: 20, spread: 0, ndc: 0.38, cap: 0.42, capHi: 0.58, half: 0.15, elev: 0.28, elevG: 0.5, T: 1.5, minH: 95, R: 38, o: { light: 1.2 } });
          else if (st === 23) showBurst({ kind: 'duck', near: 300, far: 60, spread: 0.3, lo: 0.25, hi: 0.25, R: 60 });
          else if (st === 25 || st === 26) showBurst({ kind: 'heart', near: 280, far: 120, spread: 0.6, R: 55, o: { c1: st === 25 ? 'pink' : 'red' } });
          else if (st >= 30) showBurst({ kind: 'willow', near: 240, far: 260, spread: 1.0, R: 75 });
          else if (st >= 10 && st <= 21) { if (st % 2 === 0) showBurst({ near: 240, far: 320, side: true, R: 50 }); }
          else if (st < 6 || st > 21) showBurst({ near: 240, far: 320, spread: 0.9, R: 62 });
          }   // (away, the finale's steps go by unseen)
          f.next += (st >= 30 ? 0.42 : 0.36) / k;
          if (st >= 36) S.phase = 'after';
        }
      } else if (onEarth && S.t >= S.nextShow && !under) {
        // busy during the show, none in the countdown, then fewer and fewer as it calms down
        const rate = S.phase === 'show' ? 0.8 : S.phase === 'after' ? 0.55 * Math.max(0, 1 - S.finT / (AFTER_S - 15)) : 0;
        if (rate > 0.05) { showBurst({ ducks: rnd() < 0.3, hearts: rnd() < 0.4 }); S.nextShow = S.t + (0.4 + rnd() * 1.2) / (rate * k); }
        else S.nextShow = S.t + 0.25;
        if (S.phase === 'after' && S.finT > S.encore && S.finT < AFTER_S - 30) { S.encore = S.finT + 35; for (let i = 0; i < 6; i++) setTimeout(() => showBurst({ R: 60 }), i * 450); }
      }
    }
    // the lights: the strongest bursts now, as seen from the camera
    lit.length = 0;
    for (let i = S.bursts.length - 1; i >= 0; i--) {
      const b = S.bursts[i], a = S.t - b.t0;
      if (a > 3.5) { S.bursts.splice(i, 1); continue; }
      const I = b.s * Math.min(1, a / 0.12) * Math.exp(-1.5 * a) * (rm ? 0.55 : 1);
      const dx = b.x - camera.position.x, dy = b.y - camera.position.y, dz = b.z - camera.position.z, d2 = dx * dx + dy * dy + dz * dz;
      lit.push({ b, I, score: I * b.R * b.R / (b.R * b.R + d2) });
    }
    lit.sort((p, q) => q.score - p.score); lit.length = Math.min(NL, lit.length);
    if (dHi >= dLo) { sbuf.clearUpdateRanges(); sbuf.addUpdateRange(dLo * 12, (dHi - dLo + 1) * 12); sbuf.needsUpdate = true; dLo = NS; dHi = -1; }
    if (S.phase === 'done' && !S.pending.length && !S.bursts.length && S.k < 0.01) { stars.visible = lanterns.visible = false; }
    // the goal (its ring, beam, arrow and distance) steps out of the sky while the countdown and the finale run
    // (on the Earth only: away, the arrow, the markers and the words that wait come back at once)
    const hush = onEarth && (S.phase === 'count' || S.phase === 'finale' || (S.phase === 'after' && S.finT < 6));
    if (quest) quest.hush = onEarth ? quest.hush + ((hush ? 1 : 0) - quest.hush) * Math.min(1, dt * 2) : 0;
    document.documentElement.classList.toggle('nyhush', hush); S.hush = hush;
    showBig();
  }
  // after the game's own post settings: more glow while the bursts are lit
  function post(fx) { if (S.phase === 'off' || !lit.length) return; fx.bloom = Math.max(fx.bloom, reduce() ? 0.8 : 1.0); }
  // the bursts' light on the duck itself (the hemisphere light, after the day and night's)
  function duckLight(hemi) {
    for (const { b, I } of lit) {
      const dx = b.x - P.pos.x, dy = b.y - P.pos.y, dz = b.z - P.pos.z, R = b.R, f = R * R / (R * R + dx * dx + dy * dy + dz * dz) * 0.8 * I * 0.35;
      hemi.color.r += b.c[0] * f; hemi.color.g += b.c[1] * f; hemi.color.b += b.c[2] * f;
    }
  }

  const api = {
    update, post, duckLight, start, midnight, S, stars, lanterns, burst, showBurst, due,
    stats: () => ({ block: +S.block.toFixed(3), lift: +S.lift.toFixed(3), phase: S.phase, showT: +S.showT.toFixed(1), clock: +S.clock.toFixed(1), finT: +S.finT.toFixed(1), launched: S.launched, shown: S.shown, minGap: S.minGap === undefined ? null : +S.minGap.toFixed(3), year: S.year, ny: save.ny || 0, lights: lit.length, big: bigEl.classList.contains('on') ? bigEl.textContent : '' }),
  };
  NY.api = api;
  return api;
}

// ---- the Lab: the show at once, at night over the bay by the home island
export function newYearLab(ctx) {
  return [{ id: 'newyear', group: 'Experiments', name: "New Year's show", note: 'at night over the home island: the fireworks of the first night, the countdown and the year', go() {
    ctx.goto('home'); setTimeout(() => { if (window.DV && DV.time) DV.time(23); const a = NY.api; if (a) { a.S.phase = 'off'; a.start(); } }, 700);
  } }];
}
