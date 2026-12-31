// ============================================================================
// The boat: a stout little clinker boat whose sail is a duck's webbed foot (three toes fanned from the mast, canvas
// stretched between them). It waits moored at the surface with a chain hanging into the water; the duck climbs the
// chain and sails off. This file is only what is SEEN; the physics are in player.js.
// Draw calls: boat 1, chain 1 (moored), foam collar 1, wake 1, spray 1, and one depth-only lid that keeps the sea
// (a flat sheet at y = 0) from showing inside the hull.
// Local frame: forward = -z, the deck (where the feet stand) is y = 0, right = +x, metres at size 1.
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { sin, cos, min, max, abs, pow, hypot, atan2, PI, TAU, damp, clamp, sstep, floor } from '../core/math.js';

export const BOAT = {
  float: 0.12,    // height of the deck above the water when the boat floats (size 1)
  chain: 9,       // metres of chain under the bow
  deck: 0.585,    // the deck is this far (times size) under the duck's trunk
};
const BOW = -1.9, STERN = 1.5, MAST_Z = -0.92, TACK = 1.52, MAST_TOP = 3.72, RING = [0, 0.62, -2.13];
const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;
const VIEW = /* glsl */`
vec4 nearView(vec3 p, vec3 w, vec3 dw) { vec4 v = modelViewMatrix * vec4(p, 1.); v.xyz += mat3(viewMatrix) * (dw + bend(w) - w); return v; }`;

// ---------------------------------------------------------------- the boat (one mesh; the vertex shader moves its parts)
const V_BOAT = /* glsl */`
${GLSL_COMMON}${VIEW}
in vec4 aC;      // colour, how open to the sky
in vec2 aM;      // part (0 hull, 1 sail, 2 pennant, 3 rudder), stuff (0 paint, 1 wood, 2 canvas, 3 metal, 4 lamp, 5 spar)
uniform vec4 uSail;    // boom angle, fill (signed), flutter, rudder angle
uniform vec2 uWind;    // how hard the pennant streams, its phase
out vec3 vWp; out vec3 vN; out vec3 vL; out vec4 vC; flat out float vK;
const float A0 = ${(0.07).toFixed(3)}, A1 = ${(1.5).toFixed(3)};
float belly(vec2 q) {
  float r = length(q), t = sat((atan(q.y, max(q.x, 1e-3)) - A0) / (A1 - A0));
  float h = (.52 * sin(3.14159 * t) + .15 * abs(sin(TAU * t))) * ss(.05, 1.5, r) * uSail.y;
  return h + uSail.z * sin(uTime * 11. - r * 5. + t * 4.) * .035 * r * sin(3.14159 * t);
}
void main() {
  vec3 p = position, n = normal; int part = int(aM.x + .5);
  if (part == 1) {
    vec2 q = p.xy; float h = belly(q);
    if (aM.y > 1.5 && aM.y < 2.5) n = normalize(vec3(h - belly(q + vec2(.02, 0.)), h - belly(q + vec2(0., .02)), .02));
    float c = cos(uSail.x), s = sin(uSail.x);
    vec3 D = vec3(s, 0., c), N = vec3(c, 0., -s);
    p = vec3(0., ${TACK.toFixed(3)}, ${MAST_Z.toFixed(3)}) + D * q.x + vec3(0., q.y, 0.) + N * (p.z + h);
    n = D * n.x + vec3(0., n.y, 0.) + N * n.z;
  } else if (part == 2) {
    float a = p.x, w = uWind.x, ph = uWind.y - a * 6.5;
    float sd = sin(ph) * (.05 + .09 * a) * (.4 + .6 * w) * ss(0., .3, a);
    vec3 dir = normalize(vec3(.25 * (1. - w), -.85 * (1. - w), .35 + .65 * w));
    p = vec3(sd, ${(MAST_TOP - 0.13).toFixed(3)}, ${MAST_Z.toFixed(3)}) + dir * a * .95 + vec3(0., p.y, 0.);
    n = normalize(vec3(1., 0., cos(ph) * .7));
  } else if (part == 3) {
    float c = cos(uSail.w), s = sin(uSail.w); vec3 o = vec3(0., 0., ${(STERN + 0.05).toFixed(3)}); p -= o;
    p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x) + o; n = vec3(c * n.x + s * n.z, n.y, c * n.z - s * n.x);
  }
  vec4 w = modelMatrix * vec4(p, 1.);
  vWp = w.xyz; vN = mat3(modelMatrix) * n; vL = position; vC = aC; vK = aM.y;
  gl_Position = projectionMatrix * nearView(p, w.xyz, vec3(0.));
}`;
// the same light as the solid things of the sea (sealife.js), above and under the water
const LIT = /* glsl */`
vec3 lit(vec3 alb, vec3 n, vec3 wp, float open, float gloss, float thru) {
  vec3 V = normalize(uCam - wp), L = uSun, E = sunE(wp.y); float nl = dot(n, L), d = length(uCam - wp);
  vec3 ca = wp.y > 0. ? vec3(1.) : .25 + caus(wp, d) * .8;
  vec3 am = (amb(wp, n, 1.) + sideLight(wp, n, .7) + (wp.y < 0. ? amb(wp, vec3(0., 1., 0.), 1.) * .55 : vec3(0.))) * (.35 + .65 * open);
  vec3 c = alb * (E * ca * (sat(nl) * (.3 + .7 * open) + thru * sat(-nl * .8 + .25)) + am);
  vec3 H = normalize(V + L); float fr = pow(1. - sat(dot(n, V)), 4.);
  c += E * ca * pow(sat(dot(n, H)), mix(12., 90., gloss)) * gloss * sat(nl * 3.) * open;
  c += amb(wp, reflect(-V, n), 1.) * fr * (.05 + .35 * gloss) * open;
  return c;
}`;
const F_BOAT = /* glsl */`
${GLSL_COMMON}${OUT}${LIT}
in vec3 vWp; in vec3 vN; in vec3 vL; in vec4 vC; flat in float vK;
void main() {
  vec3 n = normalize(vN), V = normalize(uCam - vWp), alb = vC.rgb; float gloss = .35, thru = 0.; int k = int(vK + .5);
  if (k == 2 && dot(n, V) < 0.) n = -n;
  float m = texture(uDetailTex, vL.zy * .37 + vL.x * .21).a;
  if (k == 0) { alb *= .86 + .28 * m; gloss = .45; }
  else if (k == 1) { // varnished wood: grain along the boat
    float g = texture(uDetailTex, vec2(vL.z * .16 + vL.y * .1, vL.x * 1.9 + vL.y * 1.3)).b;
    alb *= .62 + .72 * g; gloss = .4;
  } else if (k == 2) { // canvas: a fine weave, the sun shining through it
    float wv = texture(uDetailTex, vL.xy * 1.7).b; alb *= .88 + .22 * wv; gloss = .04; thru = .62;
    // out of the air it is a solar sail: the canvas turns to gold foil, creased, bright from both sides
    float crease = texture(uDetailTex, vL.xy * .55 + vL.z * .3).a;
    alb = mix(alb, vec3(1., .6, .13) * (.5 + .75 * crease), uSpace); gloss = mix(gloss, .95, uSpace); thru = mix(thru, .3, uSpace);
  } else if (k == 3) gloss = 1.;
  else if (k == 5) { gloss = .3; thru = .5; }                  // the sail's spars: bright from both sides
  vec3 c = lit(alb, n, vWp, vC.a, gloss, thru);
  if (k == 2) c += alb * uSpace * (.1 + .55 * pow(max(1. - abs(dot(n, V)), 0.), 3.)); // (the foil glows a little by itself, more at its edges)
  if (k == 4) c = alb * 4.;
  c += alb * .42 * ss(.02, -.1, vWp.y);                         // the painted bottom keeps its colour in the blue, as the corals do
  fragColor = fin(applyMedium(c, vWp));
}`;

// ---------------------------------------------------------------- the chain (one mesh, swaying more the deeper it hangs)
const V_CHAIN = /* glsl */`
${GLSL_COMMON}${VIEW}
in vec4 aC;
out vec3 vWp; out vec3 vN; out vec4 vC;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.); float d = max(-position.y, 0.), k = d * d * .0052;
  vec2 sw = k * vec2(sin(uTime * .8 - d * .28), .7 * cos(uTime * .63 - d * .24)); w.xz += sw;
  vWp = w.xyz; vN = mat3(modelMatrix) * normal; vC = aC;
  gl_Position = projectionMatrix * nearView(position, w.xyz, vec3(sw.x, 0., sw.y));
}`;
const F_CHAIN = /* glsl */`
${GLSL_COMMON}${OUT}${LIT}
in vec3 vWp; in vec3 vN; in vec4 vC;
void main() {
  vec3 n = normalize(vN); vec3 c = lit(vC.rgb, n, vWp, 1., 1., 0.);
  // a glint that climbs the chain: this way up
  float g = pow(.5 + .5 * sin(vWp.y * 1.4 - uTime * 3.), 14.);
  c += vC.rgb * (.5 + 2.6 * g) * step(vWp.y, 0.);
  fragColor = fin(applyMedium(c, vWp));
}`;

// ---------------------------------------------------------------- foam round the hull, and the wake
const FOAM = /* glsl */`
// broken foam out of the tiling noise: k = how much of the water is covered
float foam(vec2 p, float k) {
  float a = texture(uDetailTex, p * .23).b, b = texture(uDetailTex, p.yx * .61 + .4).b, c = texture(uDetailTex, p * .09 + .7).a;
  float n = a * .45 + b * .35 + c * .2;
  return ss(.78 - .62 * k, .92 - .46 * k, n) * sat(k * 3.);
}
uniform float uEmber;   // 1: the boat sails on lava, and its foam is fire
vec3 foamCol(vec3 wp) { return uEmber > 0. ? vec3(1.9, .75, .16) : applyMedium(vec3(.86, .95, 1.) * SKL * (1.35 + .5 * uSun.y) + vec3(.12, .9, .78) * uNk.z * 1.2, wp); }   // (at night the wake glows)`;
const V_COLLAR = /* glsl */`
${GLSL_COMMON}${VIEW}
out vec3 vWp; out vec2 vL;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; vL = position.xz; gl_Position = projectionMatrix * nearView(position, w.xyz, vec3(0.)); }`;
const F_COLLAR = /* glsl */`
${GLSL_COMMON}${OUT}${FOAM}
in vec3 vWp; in vec2 vL;
uniform vec4 uGo;   // speed 0..1, way made (metres at size 1), height above the water, how much is shown
void main() {
  float u = (vL.y - (${(BOW + 0.2).toFixed(2)})) / ${(STERN - BOW - 0.2).toFixed(2)};      // 0 at the stem, 1 at the stern
  float w = .70 * pow(sin(3.14159 * clamp(.12 + u * .62, 0., 1.)), .8) * ss(-.04, .2, u);
  vec2 e = vec2(abs(vL.x) - w, max(max(-u, u - 1.) * 3.2, 0.));
  float d = e.y > 0. ? length(vec2(max(e.x, 0.), e.y)) : e.x;
  float dark = exp(-max(d, 0.) * 3.2) * .55 * (1. - uGo.x * .95);
  // at rest a thin breathing line; under way a bow wave that opens towards the stern
  float open = .10 + .03 * sin(uTime * 1.7 + vL.y * 2.) + uGo.x * (.04 + .48 * sat(u));
  float k = ss(open, open * .1, d) * (.42 + .22 * uGo.x) + uGo.x * .42 * ss(.16, .0, abs(d - open * .8));
  k *= ss(1.75, 1.2, u) * ss(-.5, -.1, u);
  float f = foam(vec2(vL.x, vL.y - uGo.y) * 1.6, sat(k));
  float show = uGo.w * ss(.7, .15, uGo.z);
  float a = max(f * .92, dark * (1. - f)) * show;
  vec3 c = mix(uEmber > 0. ? vec3(.05, .012, .004) : applyMedium(vec3(.01, .06, .10), vWp), foamCol(vWp), f / max(max(f, dark), 1e-3));
  if (a < .004) discard;
  fragColor = vec4(c, a);
}`;
const V_WAKE = /* glsl */`
${GLSL_COMMON}
in vec4 aP;   // x, z, right x, right z
in vec4 aQ;   // side -1..1, age (seconds), strength, size
out vec3 vWp; out vec4 vQ;
void main() {
  float hw = aQ.w * (.62 + 1.9 * pow(aQ.y, .8));
  vec3 w = vec3(aP.x + aP.z * aQ.x * hw, .02, aP.y + aP.w * aQ.x * hw);
  vWp = w; vQ = aQ; gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
}`;
const F_WAKE = /* glsl */`
${GLSL_COMMON}${OUT}${FOAM}
uniform float uLife;
in vec3 vWp; in vec4 vQ;
void main() {
  float t = sat(vQ.y / uLife), x = abs(vQ.x);
  float arm = ss(.5, .86, x) * ss(1., .9, x) * (1. - t) * .88;        // the two arms of the V
  float mid = ss(.75, .1, x * (1. + 1.6 * t)) * (1. - t) * (1. - t) * .8;   // the churned water behind the stern
  float k = max(arm, mid) * vQ.z * ss(0., .04, vQ.y + .02);
  float a = foam(vWp.xz / pow(vQ.w, .7) * 1.1, sat(k)) * (.35 + .6 * (1. - t)) * vQ.z;
  if (a < .004) discard;
  fragColor = vec4(foamCol(vWp), a);
}`;
const V_DROP = /* glsl */`
${GLSL_COMMON}
in vec4 iP;   // position, size
in vec2 iL;   // age 0..1 (1: not shown), seed
out vec2 vUv; out vec2 vL; out vec3 vWp;
void main() {
  vUv = position.xy; vL = iL; float s = iL.x < 1. ? iP.w * (.45 + 1.2 * sqrt(iL.x)) : 0.;
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = iP.xyz + (R * position.x + U * position.y) * s; vWp = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
}`;
const F_DROP = /* glsl */`
${GLSL_COMMON}${OUT}
uniform float uSize, uEmber;
in vec2 vUv; in vec2 vL; in vec3 vWp;
void main() {
  float r = length(vUv); if (r > 1. || vL.x >= 1.) discard;
  float n = texture(uDetailTex, vUv * .13 + vL.y * 7.).a;
  float a = ss(1., .15, r) * ss(0., .08, vL.x) * (1. - vL.x) * ss(.28, .72, n + .4 * (1. - r));
  a *= ss(1.2 * uSize, 3.4 * uSize, distance(vWp, uCam));      // nothing right on the lens
  vec3 V = normalize(vWp - uCam);
  vec3 c = vec3(.88, .95, 1.) * (1.2 * SKL + .55 * SUNC * (.5 + .5 * max(uSun.y, 0.))) + SUNC * .7 * pow(max(dot(V, uSun), 0.), 6.);
  if (uEmber > 0.) c = mix(vec3(3., 1.5, .4), vec3(1.5, .3, .05), vL.x);   // drops of lava: yellow, cooling to red
  fragColor = vec4(c, min(a * .8, .75));
}`;

// ---------------------------------------------------------------- mesh building
// a pile of vertices: position, normal, colour + openness, (part, stuff)
class Pile {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; this.nv = 0; }
  v(p, n, c, ao, part, k) { this.p.push(p[0], p[1], p[2]); const l = hypot(n[0], n[1], n[2]) || 1; this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(c[0], c[1], c[2], ao); this.m.push(part, k); return this.nv++; }
  // a sheet f(u, v) of nu x nv cells; its normals point away from `from(p)` (or towards it with inn = true)
  sheet(f, nu, nv, o) {
    const { col, part = 0, k = 0, ao = () => 1, from, inn } = o, b = this.nv, e = 1e-3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = f(u, v), u0 = max(u - e, 0), u1 = min(u + e, 1), v0 = max(v - e, 0), v1 = min(v + e, 1);
      const a = f(u0, v), a1 = f(u1, v), c = f(u, v0), c1 = f(u, v1);
      const ax = a1[0] - a[0], ay = a1[1] - a[1], az = a1[2] - a[2], bx = c1[0] - c[0], by = c1[1] - c[1], bz = c1[2] - c[2];
      let n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      if (hypot(...n) < 1e-13) n = from ? [p[0] - from(p, u, v)[0], p[1] - from(p, u, v)[1], p[2] - from(p, u, v)[2]] : [0, 1, 0];
      if (from) { const q = from(p, u, v), s = (n[0] * (p[0] - q[0]) + n[1] * (p[1] - q[1]) + n[2] * (p[2] - q[2])) * (inn ? -1 : 1); if (s < 0) n = [-n[0], -n[1], -n[2]]; }
      this.v(p, n, typeof col === 'function' ? col(u, v, p) : col, ao(u, v, p), part, k);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = b + j * (nu + 1) + i; this.i.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1); }
  }
  // a tube along g(t), radius r(t), with closed ends
  tube(g, r, nt, ns, o) {
    const fr = (t) => {
      const a = g(max(t - 1e-3, 0)), b = g(min(t + 1e-3, 1)); let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = hypot(...d) || 1; d = d.map((x) => x / l);
      const up = abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]; const m = hypot(...s); s = s.map((x) => x / m);
      return [g(t), s, [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]]];
    };
    const at = (u, w) => { const [c, s, q] = fr(u), a = w * TAU, R = r(u), x = cos(a) * R, y = sin(a) * R; return [c[0] + s[0] * x + q[0] * y, c[1] + s[1] * x + q[1] * y, c[2] + s[2] * x + q[2] * y]; };
    this.sheet(at, nt, ns, { ...o, from: (p, u) => g(u) });
  }
  ball(c, r, o, ns = 10) { this.sheet((u, v) => { const a = u * TAU, b = v * PI; return [c[0] + r * sin(b) * cos(a), c[1] + r * cos(b), c[2] + r * sin(b) * sin(a)]; }, ns, max(ns >> 1, 3), { ...o, from: () => c }); }
  ring(c, R, r, ax, o, nt = 18, ns = 6) { // ax: 0 lies across x, 1 across y, 2 across z
    const P3 = (a, b, h) => (ax === 0 ? [c[0] + h, c[1] + a, c[2] + b] : ax === 1 ? [c[0] + a, c[1] + h, c[2] + b] : [c[0] + a, c[1] + b, c[2] + h]);
    this.sheet((u, v) => { const a = u * TAU, b = v * TAU, q = R + r * cos(b); return P3(cos(a) * q, sin(a) * q, sin(b) * r); }, nt, ns, { ...o, from: (p, u) => P3(cos(u * TAU) * R, sin(u * TAU) * R, 0) });
  }
  geo(withM = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(this.c), 4)); if (withM) g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(this.m), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(this.i), 1)); return g;
  }
}

// colours (linear)
const CORAL = [0.80, 0.13, 0.055], CREAM = [0.86, 0.78, 0.60], TEAL = [0.03, 0.34, 0.36], HONEY = [0.62, 0.30, 0.095], OAK = [0.46, 0.25, 0.10],
  ORANGE = [0.98, 0.27, 0.012], CANVAS = [0.90, 0.82, 0.66], BRASS = [0.70, 0.36, 0.05], STEEL = [0.50, 0.56, 0.60], LAMP = [1.0, 0.42, 0.06];

// the lines of the hull: u 0 at the stem, 1 at the transom
const zAt = (u, v) => BOW + 0.03 + (STERN - BOW - 0.03) * u + (1 - v) * 0.42 * pow(1 - u, 3) - 0.1 * (1 - v) * pow(u, 4);   // the stem is raked
const beam = (u) => 0.76 * pow(sin(PI * min(0.02 + 0.66 * u, 1)), 0.72);
const sheer = (u) => 0.35 + 0.66 * pow(1 - u, 2.6) + 0.16 * pow(u, 3);
const keel = (u) => -0.46 + 0.34 * pow(1 - u, 4) + 0.10 * pow(u, 3);
// v 0 at the keel, 1 at the rail; g = grown outwards by g metres
const hull = (u, v, s, g = 0) => { const a = v * 1.42; return [s * (beam(u) * pow(sin(a) / sin(1.42), 0.72) + g), keel(u) + (sheer(u) - keel(u)) * (1 - pow(cos(v * PI / 2), 1.15)), zAt(u, v)]; };
// half-width of the inside at height y
function inside(u, y) { let a = 0, b = 1; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (hull(u, m, 1)[1] < y) a = m; else b = m; } return hull(u, (a + b) / 2, 1); }

function buildBoat(tier) {
  const B = new Pile(), NU = tier > 1 ? 12 : 20, core = (p) => [0, 0.75, p[2]], TR = 0.05;
  // the planks: six strakes a side, each lapping over the one below
  const NP = 6, paint = [CORAL, CORAL, CORAL, CREAM, CREAM, TEAL], vs = [0, 0.26, 0.44, 0.58, 0.71, 0.84, 1];
  for (const s of [-1, 1]) for (let i = 0; i < NP; i++) {
    const lap = (w) => 0.034 * (1 - w) + 0.004;
    B.sheet((u, w) => hull(u, vs[i] + (vs[i + 1] - vs[i]) * w, s, i ? lap(w) * min(1, u * 9) : 0), NU, i ? 1 : 3, { col: paint[i], from: core, ao: (u, w) => (i ? 0.78 + 0.22 * (1 - w * w) : 0.85) });
    if (i) B.sheet((u, w) => hull(u, vs[i], s, (0.004 + 0.034 * w) * min(1, u * 9)), NU, 1, { col: paint[i].map((x) => x * 0.35), from: (p) => [p[0], p[1] + 1, p[2]], ao: () => 0.15 });
  }
  // inside: bare wood
  const deckY = 0;
  for (const s of [-1, 1]) B.sheet((u, w) => { const uu = 0.05 + 0.94 * u, lo = inside(uu, deckY - 0.02), top = hull(uu, 1, 1), y = lo[1] + (top[1] - lo[1]) * w, q = inside(uu, y); return [s * max(q[0] - TR, 0.004), y, q[2]]; }, NU, 3, { col: (u, w) => (w > 0.6 ? HONEY : OAK), k: 1, from: core, inn: true, ao: (u, w) => 0.4 + 0.6 * w });
  // the deck: planks with a dark seam between them
  const ND = 7;
  for (let i = 0; i < ND; i++) {
    const a = -1 + 2 * i / ND, b = a + 2 / ND, tone = 0.86 + 0.28 * ((i * 37 % 11) / 11), at = (u, w, m) => { const uu = 0.03 + 0.96 * u, q = inside(uu, deckY); return [max(q[0] - 0.02, 0) * (a + (b - a) * w), deckY - m, q[2]]; };
    B.sheet((u, w) => at(u, 0.05 + 0.9 * w, 0), 8, 1, { col: HONEY.map((x) => x * tone * 1.05), k: 1, from: (p) => [p[0], p[1] - 1, p[2]], ao: (u, w, p) => 0.72 + 0.28 * sstep(0.72, 0.3, abs(p[0])) });
  }
  B.sheet((u, w) => { const uu = 0.03 + 0.96 * u, q = inside(uu, deckY - 0.012); return [q[0] * (2 * w - 1), deckY - 0.012, q[2]]; }, 10, 2, { col: [0.08, 0.04, 0.02], from: (p) => [p[0], p[1] - 1, p[2]], ao: () => 0.3 });
  // the transom, both faces
  const tran = (u, w, dz) => { const h = hull(1, w, 1); return [h[0] * (2 * u - 1) * 0.995, h[1] + 0.09 * w * w * (1 - pow(2 * u - 1, 2)), h[2] + dz]; };
  for (const [w0, w1, col] of [[0, vs[3], CORAL], [vs[3], vs[5], CREAM], [vs[5], 1, TEAL]]) B.sheet((u, w) => tran(u, w0 + (w1 - w0) * w, 0.012), 8, 3, { col, from: () => [0, 0, 0] });
  B.sheet((u, w) => tran(u, 0.2 + 0.8 * w, -0.05), 8, 3, { col: OAK, k: 1, from: () => [0, 0.3, 9], ao: (u, w) => 0.4 + 0.6 * w });
  const crest = (u) => tran(u, 1, -0.02); B.tube(crest, () => 0.045, 10, 7, { col: HONEY, k: 1 });
  // the rail along both sides, and the stem: a post that rises and curls forward
  for (const s of [-1, 1]) B.tube((t) => { const h = hull(t, 1, s); return [h[0] - s * 0.012, h[1] + 0.012, h[2]]; }, () => 0.048, NU, 8, { col: HONEY, k: 1 });
  const stem = (t) => { if (t < 0.6) { const v = t / 0.6, h = hull(0, v, 0); return [0, h[1] - 0.01, h[2] - 0.02]; } const a = (t - 0.6) / 0.4 * 2.5, h = hull(0, 1, 0); return [0, h[1] + 0.21 * sin(a), h[2] - 0.02 - 0.21 * (1 - cos(a))]; };
  B.tube(stem, (t) => 0.062 - 0.022 * sstep(0.6, 1, t), 22, 8, { col: HONEY, k: 1 });
  { const e = stem(1); B.ball(e, 0.075, { col: BRASS, k: 3 }); }
  // the keel, deep enough to be a boat when seen from below
  B.sheet((u, w) => { const a = w * TAU, uu = 0.06 + 0.92 * u, h = hull(uu, 0, 0); return [0.032 * cos(a), h[1] - 0.05 + 0.09 * sin(a) * (0.6 + 0.4 * u), h[2]]; }, 12, 6, { col: HONEY, k: 1, from: (p, u) => [0, hull(0.06 + 0.92 * u, 0, 0)[1] - 0.05, p[2]] });
  // ribs of the hull inside, a seat behind the duck and one at the mast
  for (const uu of [0.27, 0.45, 0.63, 0.81]) for (const s of [-1, 1]) B.tube((t) => { const lo = 0.02, y = lo + (hull(uu, 1, 1)[1] - lo - 0.03) * t, q = inside(uu, y); return [s * (q[0] - TR - 0.005), y, q[2]]; }, () => 0.026, 4, 5, { col: HONEY, k: 1, ao: (t) => 0.5 + 0.5 * t });
  const seat = (z0, z1, y) => { const w = (z) => { const u = clamp((z - BOW) / (STERN - BOW), 0.02, 0.98); return inside(u, y)[0] - 0.05; };
    B.sheet((u, v) => { const z = z0 + (z1 - z0) * v; return [w(z) * (2 * u - 1), y, z]; }, 4, 1, { col: HONEY, k: 1, from: (p) => [p[0], p[1] - 1, p[2]] });
    for (const z of [z0, z1]) B.sheet((u, v) => [w(z) * (2 * u - 1), y - 0.05 * v, z], 4, 1, { col: OAK, k: 1, from: () => [0, y, (z0 + z1) / 2], ao: () => 0.6 }); };
  seat(MAST_Z - 0.16, MAST_Z + 0.14, 0.34); seat(1.08, 1.38, 0.31);
  // the mast, its bands, the masthead ball
  B.tube((t) => [0, MAST_TOP * t, MAST_Z], (t) => 0.058 - 0.022 * t, 6, 9, { col: HONEY, k: 1 });
  for (const y of [0.36, TACK - 0.02, 3.44]) B.ring([0, y, MAST_Z], 0.055 - 0.02 * y / MAST_TOP, 0.017, 1, { col: BRASS, k: 3 }, 10, 5);
  B.ball([0, MAST_TOP + 0.04, MAST_Z], 0.065, { col: BRASS, k: 3 });
  // stays from the masthead to the stem and the rails
  const line = (a, b) => B.tube((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], () => 0.008, 1, 4, { col: [0.5, 0.42, 0.3], k: 1 });
  line([0, 3.42, MAST_Z], [0, 1.03, BOW]); for (const s of [-1, 1]) { const h = hull(0.42, 1, s); line([0, 3.42, MAST_Z], h); }
  // a brass ring on the stem for the chain
  B.ring(RING, 0.085, 0.02, 0, { col: BRASS, k: 3 }, 14, 6);
  B.tube((t) => [0, RING[1] + 0.05, RING[2] + 0.32 * t], () => 0.02, 1, 5, { col: BRASS, k: 3 });
  // a lifebuoy on the transom, a lantern on the other corner
  { const o = [0.30, 0.24, STERN + 0.075]; B.ring(o, 0.15, 0.048, 2, { col: (u) => (floor(u * 8 + 0.5) % 2 ? CREAM : ORANGE) }, 24, 8); }
  { const h = hull(0.97, 1, -1), x = h[0] + 0.03, y = h[1], z = h[2]; B.tube((t) => [x, y + 0.46 * t, z], () => 0.016, 1, 5, { col: BRASS, k: 3 }); B.ball([x, y + 0.53, z], 0.068, { col: LAMP, k: 4 }); B.ring([x, y + 0.53, z], 0.07, 0.012, 1, { col: BRASS, k: 3 }, 10, 4); B.ring([x, y + 0.60, z], 0.03, 0.022, 1, { col: BRASS, k: 3 }, 8, 4); }

  // the sail, in its own flat frame: x along the boom, y up, z out of the canvas. Three toes, a web between them
  const A0 = 0.07, A1 = 1.5, RT = [1.86, 2.32, 2.06], toe = (i) => A0 + (A1 - A0) * i / 2;
  const edge = (t) => { const q = t * 2, i = min(floor(q), 1), f = q - i, r = RT[i] + (RT[i + 1] - RT[i]) * f; return r * (1 - 0.25 * pow(sin(PI * f), 0.85)); };
  const NF = tier > 1 ? 16 : 28, NR = tier > 1 ? 7 : 11;
  for (const [v0, v1, n, col] of [[0.02, 0.76, NR - 4, CANVAS], [0.76, 0.81, 1, CORAL], [0.81, 0.86, 1, CANVAS], [0.86, 1, 2, CORAL]])
    B.sheet((u, v) => { const a = A0 + (A1 - A0) * u, r = edge(u) * (v0 + (v1 - v0) * v); return [cos(a) * r, sin(a) * r, 0]; }, NF, n, { part: 1, k: 2, col });
  for (let i = 0; i < 3; i++) { // the toes: orange spars, a round tip on each
    const a = toe(i), L = RT[i] + 0.06;
    B.tube((t) => [cos(a) * L * t, sin(a) * L * t, 0], (t) => 0.046 - 0.014 * t, 12, 6, { part: 1, k: 5, col: ORANGE });
    B.ball([cos(a) * L, sin(a) * L, 0], 0.07, { part: 1, k: 5, col: ORANGE }, 8);
  }
  // the pennant: x along it (0..1), y its half height, forked
  B.sheet((u, v) => [u * (1 - 0.22 * (1 - abs(2 * v - 1)) * u), (2 * v - 1) * (0.13 - 0.05 * u), 0], 10, 2, { part: 2, k: 2, col: ORANGE });
  // the rudder and its tiller
  const zr = STERN + 0.05;
  for (const s of [-1, 1]) B.sheet((u, v) => { const y = 0.42 - 0.98 * v, d = 0.09 + 0.24 * sstep(0.35, 0.75, v); return [s * 0.026 * (1 - 0.7 * u), y, zr + d * u]; }, 3, 8, { part: 3, k: 1, col: OAK, from: () => [0, 0, zr] });
  B.tube((t) => [0, 0.66 - 0.02 * t, zr + 0.06 - 0.55 * t], () => 0.022, 2, 6, { part: 3, k: 1, col: HONEY });
  B.tube((t) => [0, 0.36 + 0.3 * t, zr + 0.05], () => 0.026, 1, 6, { part: 3, k: 1, col: OAK });
  return B.geo();
}

function buildChain(tier) {
  const B = new Pile(), pitch = 0.27, n = floor((BOAT.chain - 0.55) / pitch), nt = tier > 1 ? 8 : 10, ns = 4;
  for (let i = 0; i < n; i++) { // links, turned a quarter each time
    const y = -0.1 - i * pitch, g = (t) => { const a = t * TAU, s = sin(a), c = cos(a) * 0.075, h = 0.095 * s + 0.075 * clamp(s * 4, -1, 1); return i % 2 ? [c, y + h, 0] : [0, y + h, c]; };
    B.sheet((u, v) => { const c = g(u), a = u * TAU, b = v * TAU, r = 0.03, ox = cos(a) * cos(b) * r, oy = sin(a) * cos(b) * r, oz = sin(b) * r; return i % 2 ? [c[0] + ox, c[1] + oy, oz] : [oz, c[1] + oy, c[2] + ox]; }, nt, ns, { col: STEEL, from: (p, u) => g(u) });
  }
  // a small anchor
  const y = -0.1 - n * pitch, o = { col: [1, 0.62, 0.12] };
  B.ring([0, y - 0.02, 0], 0.11, 0.03, 2, o, 14, 6);
  B.tube((t) => [0, y - 0.12 - 0.78 * t, 0], () => 0.045, 2, 7, o);
  B.tube((t) => [-0.24 + 0.48 * t, y - 0.27, 0], () => 0.034, 2, 6, o);
  B.tube((t) => { const a = PI * (1.12 + 0.76 * t); return [cos(a) * 0.42, y - 0.50 + sin(a) * 0.42, 0]; }, (t) => 0.05 * (0.55 + 0.45 * sin(PI * t)), 10, 7, o);
  for (const s of [-1, 1]) B.sheet((u, v) => { const a = u * TAU, r = 0.085 * (1 - v); return [s * (0.39 + 0.05 * v) + cos(a) * r, y - 0.66 + 0.2 * v, sin(a) * r * 0.6]; }, 7, 1, { ...o, from: (p) => [s * 0.4, p[1], 0] });
  return B.geo(false);
}

export function createBoat({ scene, Q }) {
  const tier = Q.tier, group = new THREE.Group(); scene.add(group);
  const hold = new THREE.Group(); group.add(hold);   // the boat with its rolling and pitching
  const uSail = { value: new THREE.Vector4(0.6, 0.3, 1, 0) }, uWind = { value: new THREE.Vector2(0.3, 0) };
  const ball = (y, r) => new THREE.Sphere(new THREE.Vector3(0, y, 0), r);
  const boatGeo = buildBoat(tier); boatGeo.boundingSphere = ball(1.4, 4.2);
  const boat = new THREE.Mesh(boatGeo, worldMaterial({ vert: V_BOAT, frag: F_BOAT, uniforms: { uSail, uWind }, side: THREE.DoubleSide })); hold.add(boat);
  // the lid: writes depth only, just over the deck, before the sea sheet (render order 10) is blended in
  const lidGeo = new THREE.BufferGeometry();
  { const p = [], ix = [], n = 14, y = 0.16; for (let i = 0; i <= n; i++) { const q = inside(0.02 + 0.97 * i / n, y); p.push(-max(q[0] - 0.02, 0), y, q[2], max(q[0] - 0.02, 0), y, q[2]); if (i < n) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } lidGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); lidGeo.setIndex(ix); }
  const lid = new THREE.Mesh(lidGeo, worldMaterial({ vert: V_COLLAR, frag: `${GLSL_COMMON}${OUT}\nvoid main() { fragColor = vec4(0.); }`, side: THREE.DoubleSide, transparent: true })); lid.material.colorWrite = false; lid.renderOrder = 9.5; hold.add(lid);
  // the chain hangs straight down whatever the boat does, so it is not in `hold`
  const chainGeo = buildChain(tier); chainGeo.boundingSphere = ball(-5, 6.2);
  const chain = new THREE.Mesh(chainGeo, worldMaterial({ vert: V_CHAIN, frag: F_CHAIN, side: THREE.DoubleSide })); group.add(chain);
  // the foam collar, flat on the water
  const blend = { transparent: true, depthWrite: false, side: THREE.DoubleSide };
  const colGeo = new THREE.PlaneGeometry(4.4, 7.4); colGeo.rotateX(-PI / 2); colGeo.translate(0, 0, 0.7);
  const uGo = { value: new THREE.Vector4(0, 0, 0, 1) }, uEmber = { value: 0 };
  const collar = new THREE.Mesh(colGeo, worldMaterial({ vert: V_COLLAR, frag: F_COLLAR, uniforms: { uGo, uEmber }, ...blend })); collar.renderOrder = 11; group.add(collar);
  // the wake: a ribbon through the places the stern has been (world space: not under `group`)
  const NW = tier > 1 ? 34 : 56, CROSS = 5, LIFE = 2.3, wp = new Float32Array(NW * CROSS * 4), wq = new Float32Array(NW * CROSS * 4), wakeGeo = new THREE.BufferGeometry();
  { const ix = []; for (let i = 0; i < NW - 1; i++) for (let j = 0; j < CROSS - 1; j++) { const a = i * CROSS + j; ix.push(a, a + 1, a + CROSS, a + 1, a + CROSS + 1, a + CROSS); } wakeGeo.setIndex(ix); wakeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NW * CROSS * 3), 3)); }
  const aP = new THREE.BufferAttribute(wp, 4), aQ = new THREE.BufferAttribute(wq, 4); aP.setUsage(THREE.DynamicDrawUsage); aQ.setUsage(THREE.DynamicDrawUsage); wakeGeo.setAttribute('aP', aP); wakeGeo.setAttribute('aQ', aQ);
  const wake = new THREE.Mesh(wakeGeo, worldMaterial({ vert: V_WAKE, frag: F_WAKE, uniforms: { uLife: { value: LIFE }, uEmber }, ...blend })); wake.frustumCulled = false; wake.renderOrder = 12; wake.visible = false; scene.add(wake);
  const H = new Float32Array(NW * 7); let nH = 0, stepT = 0; // the history, newest first: x, z, right x, right z, age, strength, size
  // the spray
  const N = tier > 1 ? 80 : tier ? 150 : 260, dropGeo = new THREE.InstancedBufferGeometry(), uSize = { value: 1 };
  dropGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); dropGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 6), 6); buf.setUsage(THREE.DynamicDrawUsage);
  dropGeo.setAttribute('iP', new THREE.InterleavedBufferAttribute(buf, 4, 0)); dropGeo.setAttribute('iL', new THREE.InterleavedBufferAttribute(buf, 2, 4)); dropGeo.instanceCount = N;
  const drops = new THREE.Mesh(dropGeo, worldMaterial({ vert: V_DROP, frag: F_DROP, uniforms: { uSize, uEmber }, transparent: true, depthWrite: false })); drops.frustumCulled = false; drops.renderOrder = 26; drops.visible = false; scene.add(drops);
  const a = buf.array, vel = new Float32Array(N * 3), life = new Float32Array(N).fill(1); for (let i = 0; i < N; i++) a[i * 6 + 4] = 1;
  let next = 0, acc = 0, live = false;

  const chainTop = new THREE.Vector3(0, -1e4, 0), st = { riding: false, moored: false, x: 0, z: 0, yaw: 0.6, roll: 0, pitch: 0, side: 1, boom: 0.6, fill: 0.3, rud: 0, way: 0, air: false, vy: 0, phase: 0 };
  const eul = new THREE.Euler(0, 0, 0, 'YXZ'), tilt = new THREE.Quaternion(), v = new THREE.Vector3();
  group.visible = false;

  function moor(x, z) { if (x === null || x === undefined) { st.moored = false; chainTop.set(0, -1e4, 0); return; } st.moored = true; st.x = x; st.z = z; chainTop.set(x, 0.6, z); }
  function ride(on) { if (on && !st.riding) { nH = 0; st.air = false; st.vy = 0; st.roll = st.pitch = 0; } st.riding = !!on; if (on) { st.moored = false; chainTop.set(0, -1e4, 0); } }

  function drop(x, y, z, vx, vy, vz, size, t) { const i = next, o = i * 6; next = (next + 1) % N; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = size; a[o + 4] = 0; a[o + 5] = Math.random(); vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz; life[i] = t; live = true; }

  let floorY = 0; // the height of the water the boat is on (a wave lifts it): the spray falls back to it
  function moveDrops(dt, S) {
    drops.visible = live; if (!live) return; live = false; const g = 12 * pow(S, 0.4);
    for (let i = 0; i < N; i++) { const o = i * 6; if (a[o + 4] >= 1) continue; a[o + 4] = min(a[o + 4] + dt / life[i], 1); live = true; vel[i * 3 + 1] -= g * dt; a[o] += vel[i * 3] * dt; a[o + 1] = max(a[o + 1] + vel[i * 3 + 1] * dt, floorY + 0.03 * S); a[o + 2] += vel[i * 3 + 2] * dt; }
    buf.needsUpdate = true;
  }
  function moveWake(dt, S, x, z, rx, rz, k) { // k < 0: no boat, the old wake only fades
    for (let i = 0; i < nH; i++) H[i * 7 + 4] += dt;
    while (nH && H[(nH - 1) * 7 + 4] > LIFE) nH--;
    if (k >= 0) {
      if (nH && hypot(H[0] - x, H[1] - z) > 60 * S) nH = 0; // carried elsewhere
      stepT += dt; if (!nH || stepT > LIFE / (NW - 3)) { stepT = 0; nH = min(nH + 1, NW); H.copyWithin(7, 0, (nH - 1) * 7); }
      H[0] = x; H[1] = z; H[2] = rx; H[3] = rz; H[4] = 0; H[5] = k; H[6] = S; // the first point is always the stern itself
    }
    wake.visible = nH > 1; if (nH < 2) return;
    for (let i = 0; i < NW; i++) { const h = min(i, nH - 1) * 7, last = i >= nH - 1; for (let j = 0; j < CROSS; j++) { const o = (i * CROSS + j) * 4; wp[o] = H[h]; wp[o + 1] = H[h + 1]; wp[o + 2] = H[h + 2]; wp[o + 3] = H[h + 3]; wq[o] = j / (CROSS - 1) * 2 - 1; wq[o + 1] = H[h + 4]; wq[o + 2] = last ? 0 : H[h + 5]; wq[o + 3] = H[h + 6]; } }
    aP.needsUpdate = aQ.needsUpdate = true;
  }

  function update(dt, P, env, time) {
    const on = st.riding || st.moored; group.visible = on; if (dt > 0.1) dt = 0.1;
    const under = env.under !== undefined ? env.under : env.alt < 0;
    if (!on) { moveWake(dt, 1, 0, 0, 0, 0, -1); moveDrops(dt, 1); return; }
    lid.visible = collar.visible = !under; chain.visible = !st.riding;
    if (!st.riding) {
      // moored: swinging slowly round its chain
      const t = time, yaw = 0.6 + 0.22 * sin(t * 0.13), y = BOAT.float + 0.045 * sin(t * 1.15) + 0.02 * sin(t * 2.3 + 1);
      st.yaw = yaw; group.position.set(st.x, 0, st.z); group.scale.setScalar(1); group.rotation.set(0, -yaw, 0);
      eul.set(0.03 * sin(t * 1.15 + 1.1), 0, 0.055 * sin(t * 0.9)); hold.quaternion.setFromEuler(eul); hold.position.set(0, y, 0);
      v.set(RING[0], RING[1] - 0.08, RING[2]).applyQuaternion(hold.quaternion).add(hold.position); chain.position.copy(v); chainTop.copy(v).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -yaw).add(group.position);
      st.boom = damp(st.boom, 0.62 + 0.12 * sin(t * 0.5), 2, dt); st.fill = damp(st.fill, 0.34 + 0.1 * sin(t * 0.8), 2, dt); st.rud = 0.1 * sin(t * 0.6);
      st.phase += dt * 4; uSail.value.set(st.boom, st.fill, 0.5, st.rud); uWind.value.set(0.45 + 0.12 * sin(t * 0.7), st.phase); uGo.value.set(0, 0, 0, 1); collar.position.y = 0.015;
      moveWake(dt, 1, 0, 0, 0, 0, -1); moveDrops(dt, 1); return;
    }
    if (P.sky) {
      const S = P.size, sp = sstep(0, 1, hypot(P.vel.x, P.vel.y, P.vel.z) / (P.top || 160)), yr = clamp(P.yawRate || 0, -2.5, 2.5);
      lid.visible = collar.visible = chain.visible = false;
      group.scale.setScalar(S); group.rotation.set(0, -P.yaw, 0);
      st.pitch = damp(st.pitch, P.pitch, 10, dt); st.roll = damp(st.roll, P.roll || 0, 10, dt);
      eul.set(st.pitch, 0, st.roll); hold.quaternion.setFromEuler(eul); hold.position.set(0, 0, 0); tilt.copy(group.quaternion).multiply(hold.quaternion);
      v.set(0, -BOAT.deck * S, 0).applyQuaternion(tilt); group.position.copy(P.pos).add(v);
      if (abs(yr) > 0.45) st.side = yr > 0 ? -1 : 1;
      st.boom = damp(st.boom, st.side * (0.5 + 0.2 * sp), 3.2, dt); st.fill = damp(st.fill, clamp(st.boom * 2.2, -1, 1) * (0.32 + 0.6 * sp + 0.1 * P.boost), 5, dt);
      st.rud = damp(st.rud, clamp(-yr * 0.35, -0.6, 0.6), 9, dt); st.phase += dt * (4 + 16 * sp);
      uSail.value.set(st.boom, st.fill, 0.4 + 0.5 * sp, st.rud); uWind.value.set(0.3 + 0.7 * sstep(0, 0.35, sp), st.phase); uGo.value.set(sp, st.way, 9, 1); uSize.value = S;
      moveWake(dt, S, P.pos.x, P.pos.z, 1, 0, 0); moveDrops(dt, S); st.air = true; st.vy = 0; return;
    }
    // under way
    const S = P.size, k = pow(S, 0.4), hs = hypot(P.vel.x, P.vel.z), sp = sstep(0, 1, hs / (42 * k)), deck = P.pos.y - BOAT.deck * S, sea = P.swell || 0, lift = (deck - sea - BOAT.float * S) / S, calm = 1 - sstep(3 * k, 16 * k, hs);
    const fx = sin(P.yaw), fz = -cos(P.yaw), rx = -fz, rz = fx, yr = clamp(P.yawRate || 0, -2.5, 2.5);
    group.position.set(P.pos.x, deck, P.pos.z); group.scale.setScalar(S); group.rotation.set(0, -P.yaw - (P.spin || 0), 0);
    // it leans into the turn, lifts its nose with speed, and follows its path through a hop
    st.roll = damp(st.roll, -yr * (0.05 + 0.10 * sp), 6, dt);
    st.heel = damp(st.heel || 0, Math.atan(P.heel || 0), 6, dt); // the wave's slope across the boat
    const airborne = lift > 0.22, hop = airborne || abs(P.vel.y) > 1.5 * k ? clamp(atan2(P.vel.y, max(hs, 12 * k)) * 0.8, -0.32, 0.38) : 0;
    // (a brake lifts the bow and spills the sail: P.bow, set by the player's code when the stick is pulled back)
    const bow = P.bow || 0;
    st.pitch = damp(st.pitch, 0.075 * sp + hop + 0.21 * bow, airborne ? 7 : 9, dt);
    const chop = sp * (airborne ? 0 : 1) * 0.012;
    eul.set(st.pitch + calm * 0.03 * sin(time * 1.3) + chop * sin(time * 17), 0, st.roll + calm * 0.05 * sin(time * 0.95) + chop * 0.6 * sin(time * 13) - st.heel); hold.quaternion.setFromEuler(eul);
    hold.position.set(0, calm * 0.02 * sin(time * 1.2), 0); tilt.copy(group.quaternion).multiply(hold.quaternion);
    // the sail swings to the outside of the turn, so that the way ahead stays clear on the inside
    if (abs(yr) > 0.45) st.side = yr > 0 ? -1 : 1;
    st.boom = damp(st.boom, st.side * (0.62 + 0.38 * sp), 3.2, dt); st.fill = damp(st.fill, clamp(st.boom * 2.2, -1, 1) * (0.32 + 0.68 * sp + 0.12 * P.boost) * (1 - 0.8 * bow), 5, dt);
    st.rud = damp(st.rud, clamp(-yr * 0.35, -0.6, 0.6), 9, dt); st.phase += dt * (4 + 16 * sp); st.way = (st.way + hs * dt / S) % 1000;
    uSail.value.set(st.boom, st.fill, 0.4 + 0.5 * sp, st.rud); uWind.value.set(0.3 + 0.7 * sstep(0, 0.35, sp), st.phase); uGo.value.set(sp, st.way, max(lift, 0), 1);
    collar.position.y = (0.015 + sea - deck) / S; uSize.value = S;
    // the wake starts under the stern
    floorY = sea; moveWake(dt, S, P.pos.x - fx * 1.0 * S, P.pos.z - fz * 1.0 * S, rx, rz, airborne ? 0 : sstep(0.03, 0.4, sp) * (1 - sstep(0.25, 1.1, sea)));
    // bow spray, thrown out to both sides; a crown of it when the boat comes down from a hop
    const R = Math.random, put = (out, up, size, keep, zz) => { const s = R() < 0.5 ? -1 : 1, w = (0.25 + 0.35 * R()) * S, b = zz * S; drop(P.pos.x - fx * b + rx * s * w, sea + 0.08 * S, P.pos.z - fz * b + rz * s * w, P.vel.x * keep + rx * s * out * k, up * k, P.vel.z * keep + rz * s * out * k, size * S, 0.4 + 0.4 * R()); };
    if (!airborne && sp > 0.12) { acc += dt * N * 1.3 * sp; while (acc >= 1) { acc -= 1; put(2.2 + 3.6 * R(), (1.6 + 3 * R()) * (0.5 + 0.6 * sp), 0.035 + 0.085 * R() * R() + 0.02 * R(), 0.94 - 0.12 * R(), -1.35 + 0.7 * R()); } } else acc = 0;
    if (st.air && !airborne) { const n = floor(N * 0.4), h = clamp(-st.vy / (6 * k), 0.4, 1.2); for (let i = 0; i < n; i++) put((2 + 5 * R()) * h, (2.5 + 4.5 * R()) * h, 0.05 + 0.13 * R() * R(), 0.92 - 0.1 * R(), -1.5 + 2.8 * R()); }
    st.air = airborne; st.vy = P.vel.y; moveDrops(dt, S);
  }
  const tris = { boat: boatGeo.index.count / 3, chain: chainGeo.index.count / 3, wake: wakeGeo.index.count / 3, spray: N * 2, collar: 2, lid: lidGeo.index.count / 3 };
  return { ember: (k) => { uEmber.value = k; }, group, moor, ride, update, chainTop, tilt, st, stats: () => tris };
}
