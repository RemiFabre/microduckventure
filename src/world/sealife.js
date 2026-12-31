// ============================================================================
// Life and things in the sea: rocks, sponge and coral gardens, floating boulders, fish schools, manta rays,
// bubbles (vents and the duck's own trail), the shipwreck and the stone whale tail.
// Meshes, the solid / fish / manta / bubble shaders and the placement habits are ported from Abyssal Garden
// (source/src/world.js, shaders.js), Copyright (c) 2026 Maksymilian Dendura, MIT licence. Changed for this game:
// everything lives in slots that wrap around the player, so the sea never ends.
// ============================================================================
import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, O as TO, kelpDensity, PIT, pitDist, pitDrop } from './terrain.js';
import * as MS from '../sea/meshes.js';
import { rnd, rr, rseed, TAU, PI, floor, cos, sin, pow, min, max, hypot, ihash, qAxis, qMul, qFromY, qRand, fract } from '../core/math.js';

const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;

// ---------------------------------------------------------------- solid things (rock, stone, wood, sponge, coral)
const V_SOLID = /* glsl */`
${GLSL_COMMON}
in float aux;
in vec4 iA, iB, iC;   // position + scale, rotation, (material, seed, texture scale, bob)
uniform float uPropFar;
out vec3 vWp; out vec3 vN; out vec3 vOp; out vec3 vOn; flat out vec4 vM; flat out vec4 vQ; out float vAo;
void main() {
  float sc = iA.w * (1. - ss(uPropFar * .8, uPropFar, distance(iA.xyz, uCam)));
  vec3 w = iA.xyz + qrot(iB, position * sc);
  w.y += sin(uTime * .3 + iC.y * 40.) * iC.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
  vWp = w; vN = qrot(iB, normal); vOp = position * iA.w + iC.y * 37.; vOn = normal; vM = iC; vQ = iB; vAo = aux;
}`;
const F_SOLID = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vOp; in vec3 vOn; flat in vec4 vM; flat in vec4 vQ; in float vAo;
struct TP { float h; float c; vec3 n; };
TP tri(vec3 p, vec3 n, float s) {
  vec3 w = pow(abs(n), vec3(4.)); w /= (w.x + w.y + w.z);
  vec4 x = texture(uDetailTex, p.zy * s), y = texture(uDetailTex, p.xz * s), z = texture(uDetailTex, p.xy * s);
  TP o; o.h = x.b * w.x + y.b * w.y + z.b * w.z; o.c = x.a * w.x + y.a * w.y + z.a * w.z;
  vec2 a = x.rg * 2. - 1., b = y.rg * 2. - 1., c = z.rg * 2. - 1.;
  o.n = vec3(0., a.y, a.x) * w.x + vec3(b.x, 0., b.y) * w.y + vec3(c.x, c.y, 0.) * w.z;
  return o;
}
void main() {
  int mat = int(vM.x + .5); float sd = vM.y; float fl_ = gl_FrontFacing ? 1. : -1.;
  vec3 on = normalize(vOn) * fl_, n0 = normalize(vN) * fl_;
  float dist = length(vWp - uCam);
  float ts = mat >= 2 ? vM.z : 1.;
  TP A = tri(vOp, on, .1 * ts), B = tri(vOp, on, .43 * ts), C = tri(vOp, on, 1.9 * ts);
  vec4 Wd = texture(uDetailTex, vec2(vOp.x * .06, (vOp.y + vOp.z) * .7));
  float big = texture(uDetailTex, vOp.xz * .013 + vOp.y * .021).a;
  float big2 = texture(uDetailTex, vOp.zx * .031 + vOp.y * .043 + .37).a;
  vec4 sk = texture(uDetailTex, vec2((vOp.x + vOp.z) * .33, vOp.y * .035));
  vec4 sk2 = texture(uDetailTex, vec2((vOp.x - vOp.z) * 1.1, vOp.y * .11));
  vec3 ca = caus(vWp, dist);
  float hgt = A.h * .5 + B.h * .35 + C.h * .15;
  float bump = 1.7, gloss = .1, vao = 1., flu = 0., sgro = 0.; vec3 alb = vec3(0.), emi = vec3(0.);
  if (mat <= 1) {
    // layered rock: grey / olive / brown beds, warm encrustation patches, algae on up-facing parts
    float st = vOp.y * .55 + A.h * 1.6 + big * 5. + big2 * 3.;
    float bed = hs(floor(st)), sf = fract(st);
    alb = mix(vec3(.11, .12, .13), vec3(.33, .30, .25), sat(A.c * 1.5 - .25));
    alb = mix(alb, mix(vec3(.26, .19, .10), vec3(.20, .22, .14), bed), ss(.42, .66, big) * .7);
    alb *= mix(.72, 1.15, bed) * (1. - .45 * ss(.12, .0, sf) * (1. - abs(on.y)));
    float enc = ss(.46, .6, big2 * .6 + B.c * .5) * ss(.3, .6, hgt);
    alb = mix(alb, mix(vec3(.34, .07, .10), vec3(.40, .25, .07), ss(.45, .6, A.c)) * (.5 + .8 * B.h), enc * .75);
    alb = mix(alb, vec3(.50, .50, .46) * (.5 + .7 * C.h), ss(.60, .70, B.c * .6 + C.c * .5) * .5);
    float alg = ss(-.1, .6, n0.y) * ss(.3, .52, B.c * .55 + big * .5);
    alb = mix(alb, vec3(.035, .14, .07), alg * .8);
    alb *= (.22 + 1.3 * hgt);
    sgro = -ss(.14, .0, sf) * (1. - abs(on.y)) * 1.2;
  } else if (mat == 2) {
    // whale fluke: smooth pale stone with dark streaks running along its length
    alb = mix(vec3(.42, .47, .48), vec3(.10, .13, .15), ss(.40, .62, sk.a * .6 + sk2.b * .5)) * (.75 + .3 * B.h);
    alb = mix(alb, vec3(.60, .64, .62), ss(.62, .75, sk2.a) * .5);
    gloss = .9; bump = .3;
  } else if (mat == 3) {
    // old ship timber, planked, greened
    alb = mix(vec3(.13, .085, .05), vec3(.36, .25, .14), Wd.b) * (.6 + .5 * B.h);
    float pk = fract(atan(vOp.z, 2. - vOp.y) * 7.);
    alb *= .35 + .65 * ss(0., .12, min(pk, 1. - pk));
    alb = mix(alb, vec3(.08, .22, .16), ss(.5, .7, A.c) * .6);
    gloss = .2; bump = .7;
  } else if (mat == 4) {
    float hue = fract(sd * 7.31);
    alb = mix(vec3(.60, .17, .08), vec3(.64, .35, .10), fract(hue * 3.));
    if (hue > .75) alb = vec3(.44, .18, .42);
    alb *= (.45 + .75 * B.h) * (.7 + .3 * C.h);
    vao = vAo * vAo; gloss = .2; bump = 1.4; flu = .55;
  } else {
    float hue = fract(sd * 5.73);
    alb = mix(vec3(.80, .08, .10), vec3(.90, .22, .40), fract(hue * 4.));
    if (hue > .7) alb = vec3(.88, .42, .10);
    if (hue > .9) alb = vec3(.55, .22, .75);
    alb *= (.4 + .8 * B.h) * (.5 + .9 * vAo * vAo);
    alb = mix(alb, vec3(1., .75, .6), ss(.8, 1., vAo) * .35);
    emi = alb * (.01 + .4 * uNk.z); flu = .75; gloss = .25; bump = 1.5;   // (at night the coral fluoresces a little)
  }
  vec3 N = normalize(qrot(vQ, normalize(on + (A.n * .85 + B.n * .65 + C.n * .45 * ss(60., 12., dist)) * bump + vec3(0., sgro, 0.))));
  vec3 L = uSun, V = normalize(uCam - vWp);
  float ao = vao * ss(.12, .6, hgt) * (.6 + .4 * ss(-.6, .5, n0.y));
  vec3 E = sunE(vWp.y);
  float ndl = sat(dot(N, L));
  vec3 am = (amb(vWp, N, 1.) + sideLight(vWp, N, .7)) * ao;
  vec3 dl = E * ndl * (.12 + mix(vec3(.5), ca, ss(.1, .45, dot(n0, L))) * 1.25);
  vec3 c = alb * (dl + am) + emi + alb * flu * dot(dl + am, vec3(.1, .5, .5));
  vec3 H = normalize(V + L);
  c += E * (.25 + ca * .5) * pow(sat(dot(N, H)), mix(10., 70., gloss)) * gloss * ndl * 1.8;
  c += (amb(vWp, reflect(-V, N), 1.) + sideLight(vWp, reflect(-V, N), .7)) * ao * (.08 + gloss) * .6 * pow(1. - sat(dot(N, V)), 2.5);
  fragColor = fin(applyMedium(c, vWp) + sonar(vWp, 0.) * .6);
}`;

// ---------------------------------------------------------------- fish + mantas (all motion in the vertex shader)
const V_FISH = /* glsl */`
${GLSL_COMMON}
in float aux; in vec4 iB; in float iSlot;
uniform sampler2D uSlots;
out vec3 vWp; out vec3 vN; out vec3 vOp; flat out float vSd; flat out float vSc; // sea pass
void main() {
  vec4 a = texelFetch(uSlots, ivec2(int(iSlot + .5), 0), 0); // school: centre + radius (0 = none)
  if (a.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float s = iB.x; vec3 h = vec3(hs(s), hs(s + .37), hs(s + .71));
  float R = a.w, t = uTime;
  float ta = t * iB.y + iB.w * 6.3 + (h.x - .5) * (26. / R);
  float ph = iB.w * 17.;
  vec3 P = a.xyz + vec3(R * cos(ta), 2.2 * sin(3. * ta + ph), R * .6 * sin(ta));
  vec3 T = normalize(vec3(-R * sin(ta), 6.6 * cos(3. * ta + ph), R * .6 * cos(ta))) * sign(iB.y);
  vec3 S = normalize(cross(vec3(0., 1., 0.), T)), Up = cross(T, S);
  vec3 off = S * ((h.y - .5) * 5. + sin(t * .6 + s * 40.) * .5) + Up * ((h.z - .5) * 3.2 + cos(t * .5 + s * 31.) * .4);
  // the school scatters as the duck rushes through
  vec3 c0 = P + off; vec3 dv = c0 - uDuck.xyz; float dq = length(dv);
  off += (dv / max(dq, .1)) * ss(7., 1., dq) * 3.5;
  vec3 l = position * iB.z * (.75 + .5 * h.z);
  if (iB.z < .36) l *= ss(60., 44., distance(a.xyz, uCam)); // sea pass: the small schools near the swimmer fade in from afar
  l.z += sin(t * 9. + s * 50. + l.x * 5.) * .22 * (.25 * iB.z - l.x);
  vec3 w = P + off + T * l.x + Up * l.y + S * l.z;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vWp = w; vN = T * normal.x + Up * normal.y + S * normal.z; vOp = position; vSd = s;
  vSc = iB.z < .36 ? iB.w : -1.; // sea pass
}`;
const F_FISH = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vOp; flat in float vSd; flat in float vSc; // sea pass
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  vec3 L = uSun, V = normalize(uCam - vWp);
  vec3 alb = mix(vec3(.50, .68, .80), vec3(.10, .22, .40), ss(-.05, .2, vOp.y));
  alb = mix(alb, vec3(.95, .8, .3), step(.86, fract(vSd * 7.7)) * .6);
  alb = mix(alb, vec3(1., .45, .2), step(.93, fract(vSd * 3.3)) * .7);
  if (vSc >= 0.) alb = mix(vec3(.9, .92, .85), vSc < .3 ? vec3(1., .78, .12) : vSc < .55 ? vec3(.15, .5, 1.) : vSc < .8 ? vec3(1., .42, .12) : vec3(.2, .95, .7), ss(-.25, .15, vOp.y) * .8 + .2) * 1.35; // sea pass: bright reef colours
  vec3 E = sunE(vWp.y);
  vec3 c = alb * (E * (.25 + .75 * sat(dot(n, L))) + amb(vWp, n, 1.) * 1.3);
  c += E * pow(sat(dot(n, normalize(V + L))), 24.) * 1.6 + vec3(.3, .6, .7) * pow(1. - sat(dot(n, V)), 3.) * .25;
  // at night most fish glow: softly all over, brighter along each flank and at the eye (src/game/daynight.js)
  if (uNk.z > .01 && fract(vSd * 5.1) < .65) {
    float ln = ss(.032, .008, abs(vOp.y + .035)) * ss(-.30, -.14, vOp.x) * ss(.42, .26, vOp.x) + ss(.03, .012, length(vOp.xy - vec2(.36, .04)));
    c += (vSc >= 0. ? alb * .9 : vec3(.2, .85, 1.)) * (.45 + ln * 2.6) * uNk.z;   // (the whole fish softly: far away the line is under a pixel)
  }
  fragColor = fin(applyMedium(c, vWp) + sonar(vWp, .4 + 1.6 * pow(1. - abs(dot(n, V)), 2.)));
}`;
const V_MANTA = /* glsl */`
${GLSL_COMMON}
in float aux; in vec4 iB; in float iSlot;
uniform sampler2D uSlots; uniform float uGold; // (the golden manta's slot, woken by the sonar; -1: none)
out vec3 vWp; out vec3 vN; out vec3 vOp; flat out float vSd;
void main() {
  vec4 a = texelFetch(uSlots, ivec2(int(iSlot + .5), 0), 0);
  if (a.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float t = uTime, R = a.w, sz = iB.z;
  float ta = t * iB.y + iB.x;
  vec3 P = a.xyz + vec3(R * cos(ta), 2.5 * sin(2. * ta + iB.w), R * .75 * sin(ta));
  vec3 T = normalize(vec3(-R * sin(ta), 5. * cos(2. * ta + iB.w), R * .75 * cos(ta))) * sign(iB.y);
  vec3 S = normalize(cross(vec3(0., 1., 0.), T)), Up = cross(T, S);
  float bank = -.28 * sign(iB.y);
  vec3 S2 = S * cos(bank) + Up * sin(bank); Up = Up * cos(bank) - S * sin(bank); S = S2;
  float u = aux, au = abs(u);
  float fp = t * 1.25 + iB.w * 5. - au * 1.2;
  float amp = .36 * pow(au, 1.6);
  vec3 l = position;
  l.y += amp * sin(fp) - .1 * sin(t * 1.25 + iB.w * 5.);
  float tail = ss(-.5, -1.9, l.z) * step(au, .001);
  l.x += tail * sin(t * .8 + l.z * 2.) * .12;
  float sl = (.576 * pow(au, .6) * sin(fp) - .43 * pow(au, 1.6) * cos(fp)) * sign(u);
  vec3 ln = normalize(vec3(normal.x - sl * normal.y, normal.y + sl * normal.x, normal.z));
  vec3 w = P + (S * l.x + Up * l.y + T * l.z) * sz;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vWp = w; vN = S * ln.x + Up * ln.y + T * ln.z; vOp = position; vSd = iB.w + step(abs(iSlot - uGold), .1) * 10.;
}`;
const F_MANTA = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vOp; flat in float vSd;
void main() {
  float dist = length(vWp - uCam);
  vec3 ca = caus(vWp, dist);
  vec4 tx = texture(uDetailTex, vOp.xz * .9 + vSd);
  vec3 n = normalize(vN + (vec3(tx.r, 0., tx.g) - vec3(.5, 0., .5)) * .5); vec3 L = uSun, V = normalize(uCam - vWp);
  float top = ss(-.2, .25, normalize(vN).y);
  float au = abs(vOp.x);
  float gill = ss(.25, .0, abs(au - .13) * 8.) * ss(.04, .12, vOp.z) * ss(.34, .26, vOp.z) * ss(.2, .8, sin(vOp.z * 110.));
  vec3 belly = vec3(.13, .17, .21) * (.6 + .6 * tx.b) * (1. - .7 * gill);
  belly = mix(belly, vec3(.05, .08, .11), sat(ss(.45, .9, au + tx.a * .35) + ss(-.1, -.4, vOp.z + tx.b * .2) * .7));
  vec3 back = vec3(.04, .065, .10) + vec3(.10, .16, .2) * ss(.5, .75, tx.a);
  back = mix(back, vec3(.36, .46, .52), ss(.25, .0, abs(au - .26) * 3.5 + abs(vOp.z - .12) * 5.) * .8);
  vec3 alb = mix(belly, back, top);
  float gold = step(5., vSd); alb = mix(alb, vec3(.85, .6, .2) * (.5 + .6 * tx.a), gold);
  vec3 E = sunE(vWp.y);
  float ndv = sat(dot(n, V));
  vec3 ir = .5 + .5 * cos(TAU * (vec3(0., .33, .67) + ndv * 1.1 + tx.a * 1.5 + .55));
  vec3 fillN = vec3(n.x, abs(n.y) * .55 + .25, n.z);
  vec3 c = alb * (E * sat(dot(n, L)) * (.3 + ca * .6) + amb(vWp, fillN, 1.) * 1.1 + sideLight(vWp, n, 1.) * .8);
  c += ir * vec3(.35, .16, .6) * (.07 + .22 * tx.b) * (.4 + E.g * .2 * ca.g) * (1. - top * .3);
  c += E * pow(sat(dot(n, normalize(V + L))), 30.) * .5 * (.3 + ca * .5);
  vec3 sky = amb(vWp, vec3(0., 1., 0.), 1.);
  c += alb * sky * ca * .3 * (1. - top) + sky * pow(1. - ndv, 3.) * .35;
  c += vec3(.25, .85, 1.) * ss(.78, .92, tx.a) * top * 1.8 * uNk.z;   // (at night: glowing spots on its back)
  fragColor = fin(applyMedium(c, vWp) + (vec3(1., .65, .15) * gold * (.16 + .3 * pow(1. - ndv, 2.)) + sonar(vWp, .3 + 1.4 * pow(1. - ndv, 2.)) * mix(vec3(1.), vec3(3.2, .75, .05), gold)) * ss(1.5, 6., dist));
}`;

export const MANTA_FRAG = F_MANTA; // LAB (ride a manta): the rideable manta is drawn with the same skin

// ---------------------------------------------------------------- bubbles
const BUB_COMMON = /* glsl */`
vec4 bubbleColor(vec2 uv, vec4 pr, vec3 wp) {
  float t = uTime;
  float an = atan(uv.y, uv.x + 1e-4);
  float big = ss(.04, .22, pr.y);
  float r = length(uv) / (.9 + big * .05 * sin(an * 3. + t * 5. + pr.x * 40.) + big * .02 * sin(an * 5. - t * 7.));
  float aa = fwidth(r) * 1.5;
  float sm = ss(.12, .5, aa); // sea pass: a bubble only a few pixels wide reads as a bright silver speck
  float disc = 1. - ss(1. - aa, 1., r);
  float rim = ss(.55, .98, r);
  float hl = ss(.34, .0, length(uv - vec2(-.36, .42))) + .5 * ss(.2, .0, length(uv - vec2(.4, -.42)));
  vec3 E = sunE(wp.y);
  vec3 hi = fogIn(wp, vec3(0., 1., 0.), 80.) * 1.5;
  vec3 lo = fogIn(wp, vec3(0., -1., 0.), 80.);
  vec3 c = mix(lo, hi, ss(-.5, .8, uv.y + rim * .4)) * (.5 + 1.2 * rim) + (E + vec3(.1, .26, .34)) * (hl * 1.6 + sm * .9) + E * rim * rim * .25; // sea pass: a silver glint even in the deep
  float al = disc * sat(.03 + rim * rim * rim * .9 + hl + sm * .45) * pr.z; // sea pass
  vec3 v = wp - uCam; float d = length(v);
  float T = exp(-SIG.g * d) * ss(.8, 2.2, d);
  c = c * T + fogIn(uCam, v / d, d) * (1. - T);
  al *= mix(.35, 1., T);
  return vec4(min(max(c * al, vec3(0.)), vec3(20.)), al);
}`;
const V_BUB = /* glsl */`
${GLSL_COMMON}
in vec4 iA, iB; in float iSlot;
uniform sampler2D uSlots; uniform vec3 uCR, uCU;
out vec2 vUv; flat out vec4 vPr; out vec3 vWp;
void main() {
  vec4 a = texelFetch(uSlots, ivec2(int(iSlot + .5), 0), 0); // vent: position + water depth above it (0 = none)
  if (a.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.; float t = uTime;
  float life = fract(t * iB.y / a.w + iB.x);
  float h = life * a.w;
  vec3 p = a.xyz + vec3(iA.x, h, iA.z);
  float wob = iB.w * (.3 + h * .035);
  p.x += sin(t * 1.7 + iB.x * 50. + h * .6) * wob + sin(h * .13 + iB.x * 9.) * iB.w * 2.;
  p.z += cos(t * 1.3 + iB.x * 33. + h * .5) * wob + cos(h * .11 + iB.x * 7.) * iB.w * 2.;
  float sz = iA.w * (.55 + .7 * life) * ss(0., .03, life) * ss(0., -1.2, p.y);
  vec3 w = p + (normalize(uCR) * q.x + normalize(uCU) * q.y) * sz;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vUv = q; vWp = p;
  vPr = vec4(iB.x, sz, 1., 0.);
}`;
const F_BUB = /* glsl */`
${GLSL_COMMON}${OUT}${BUB_COMMON}
in vec2 vUv; flat in vec4 vPr; in vec3 vWp;
void main() { fragColor = bubbleColor(vUv, vPr, vWp); }`;
// the duck's trail: bubbles born where it passed (position, size) at a time, rising and fading
const V_TRAIL = /* glsl */`
${GLSL_COMMON}
in vec4 iA; in vec4 iB; // position + size ; birth time, seed, drift x, drift z
uniform vec3 uCR, uCU;
out vec2 vUv; flat out vec4 vPr; out vec3 vWp;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  float age = uTime - iB.x, lifeT = 1.1 + iB.y * 1.3, life = age / lifeT;
  if (age < 0. || life >= 1. || iA.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 p = iA.xyz + vec3(iB.z, .9 + iB.y, iB.w) * age * (.5 + .5 * (1. - life)) + vec3(sin(age * 9. + iB.y * 40.), 0., cos(age * 8. + iB.y * 31.)) * .05 * age;
  float sz = iA.w * (.5 + 1.3 * life) * ss(-.02, -.4, p.y);
  vec3 w = p + (normalize(uCR) * q.x + normalize(uCU) * q.y) * sz;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vUv = q; vWp = p;
  vPr = vec4(iB.y, sz, ss(1., .55, life) * ss(0., .06, life), 0.);
}`;

export function createSeaLife({ Q, scene, camU }) {
  const group = new THREE.Group(); scene.add(group);
  const B = 320, tier = Q.tier;

  // ---- meshes: rocks come in 3 levels of detail, the garden things in one
  const P = MS.SPONGE_PROFILES, G3 = (m) => MS.toGeometry(m);
  const rockLods = (sd) => [G3(MS.rockChunk(sd, tier > 1 ? 2 : 3)), G3(MS.rockChunk(sd, 2)), G3(MS.rockChunk(sd, 1))];
  const types = [
    rockLods(1), rockLods(7), rockLods(13), rockLods(22),                                                    // 0-3 rocks
    [G3(MS.lathe(P.barrel.profile, P.barrel.seg, P.barrel.lump, P.barrel.ribs))], [G3(MS.lathe(P.vase.profile, P.vase.seg, P.vase.lump, P.vase.ribs))], [G3(MS.lathe(P.bowl.profile, P.bowl.seg, P.bowl.lump, P.bowl.ribs))], // 4-6 sponges
    [G3(MS.coral(0, true))], [G3(MS.coral(1, tier > 0))], [G3(MS.tubes())],                                  // 7-9 corals, tubes
  ];
  const uRockFar = { value: 150 }, uGardenFar = { value: 80 };
  const matRock = worldMaterial({ vert: V_SOLID, frag: F_SOLID, uniforms: { uPropFar: uRockFar } });
  const matGarden = worldMaterial({ vert: V_SOLID, frag: F_SOLID, uniforms: { uPropFar: uGardenFar } });

  // ---- a field of props: NC cluster slots on a square of side B that wraps around the player, PER props each.
  // The CPU keeps every prop (12 floats); each frame the visible ones are copied into one instanced list per
  // (mesh, level of detail), so nothing hidden or far costs a vertex.
  const NC = tier > 1 ? 150 : tier ? 260 : 420, PER = 12;
  const slotXZ = new Float32Array(NC * 2), cell = new Int32Array(NC * 2).fill(1 << 30), slotPos = new Float32Array(NC * 2), slotOn = new Uint8Array(NC);
  rseed(21);
  { const n = Math.ceil(Math.sqrt(NC)), c = B / n; for (let i = 0; i < NC; i++) { slotXZ[i * 2] = ((i % n) + rr(0.1, 0.9)) * c; slotXZ[i * 2 + 1] = (floor(i / n) + rr(0.1, 0.9)) * c; } }
  // slots come in three kinds: 0 rocks on the ground, 1 a garden of sponges and corals, 2 a cluster of floating boulders
  const kindOf = (i) => (i % 9 === 4 ? 2 : i % 3 === 0 ? 0 : 1);
  const typeOf = (i, k) => { const kd = kindOf(i), h = ihash(i, k, 3); return kd === 1 ? (k < 2 ? floor(h * 4) : 4 + floor(h * 6)) : floor(h * 4); };
  const pd = new Float32Array(NC * PER * 12), ptype = new Uint8Array(NC * PER), cap = new Int32Array(10);
  for (let i = 0; i < NC; i++) for (let k = 0; k < PER; k++) { const t = typeOf(i, k); ptype[i * PER + k] = t; cap[t]++; }
  const lists = types.map((lods, t) => lods.map((g) => {
    const ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; ig.setAttribute('position', g.attributes.position); ig.setAttribute('normal', g.attributes.normal); ig.setAttribute('aux', g.attributes.aux);
    const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap[t] * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
    ig.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); ig.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); ig.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
    ig.instanceCount = 0; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    const m = new THREE.Mesh(ig, t < 4 ? matRock : matGarden); m.frustumCulled = false; m.visible = false; group.add(m);
    return { buf, a: buf.array, mesh: m, ig, n: 0, tris: g.index.count / 3 };
  }));
  const put = (i, k, x, y, z, sc, q, mat, seed, bob) => { const o = (i * PER + k) * 12; pd[o] = x; pd[o + 1] = y; pd[o + 2] = z; pd[o + 3] = sc; pd[o + 4] = q[0]; pd[o + 5] = q[1]; pd[o + 6] = q[2]; pd[o + 7] = q[3]; pd[o + 8] = mat; pd[o + 9] = seed; pd[o + 10] = 1; pd[o + 11] = bob; };
  const R = (i, k, s) => ihash(i * 131 + k, s, 9), Q0 = [0, 0, 0, 1];
  function fillSlot(i, kx, kz) {
    const x0 = slotXZ[i * 2] + kx * B, z0 = slotXZ[i * 2 + 1] + kz * B, kd = kindOf(i);
    slotPos[i * 2] = x0; slotPos[i * 2 + 1] = z0;
    const y0 = terrain(x0, z0), mesa = TO[3], land = TO[4];
    const u = ihash(kx * 13 + i, kz * 7 + i * 3, 4), near0 = hypot(x0, z0) < 14;
    // gardens like rock (mesa tops and flanks) and open sand; floating boulders hang over deep sand
    let on = land < 0.02 && y0 < -6 && !near0 && pitDist(x0, z0) > PIT.r2 + 10; // (a cluster is up to 8 m wide: none in the pit)
    if (kd === 1) on = on && (mesa > 0.5 || hypot(x0, z0) < 80 ? u < 0.9 : u < 0.45) && kelpDensity(x0, z0) < 0.6; // sea pass: twice the coral and sponge gardens round the start
    if (kd === 2) on = on && mesa < 0.1 && y0 < -30 && u < 0.55;
    if (kd === 0) on = on && u < 0.75;
    slotOn[i] = on ? 1 : 0;
    if (!on) { for (let k = 0; k < PER; k++) pd[(i * PER + k) * 12 + 3] = 0; return; }
    const bobs = kd === 2, hy = bobs ? y0 + 10 + 14 * R(i, 99, 1) : 0, spread = kd === 1 ? 2.4 + 2.6 * R(i, 98, 2) : bobs ? 5 + 3 * R(i, 98, 2) : 6;
    const sd = R(i, 97, 3);
    for (let k = 0; k < PER; k++) {
      const t = ptype[i * PER + k];
      const a = R(i, k, 1) * TAU, r = Math.sqrt(R(i, k, 2)) * spread, x = x0 + cos(a) * r, z = z0 + sin(a) * r;
      if (bobs) {
        const sc = R(i, k, 3) < 0.15 ? 1.8 + 1.4 * R(i, k, 4) : 0.35 + 1.15 * R(i, k, 4);
        rseed(i * 100 + k); put(i, k, x, min(hy + (R(i, k, 5) - 0.5) * spread * 1.2, -2 - sc), z, sc, qRand(), 1, sd, 0.12 + 0.28 * R(i, k, 6));
        continue;
      }
      const y = terrain(x, z), gx = TO[1], gz = TO[2], gl = hypot(gx, gz, 1), nx = -gx / gl, ny = 1 / gl, nz = -gz / gl;
      if (TO[4] > 0.02 || y > -4) { put(i, k, 0, 0, 0, 0, Q0, 1, 0, 0); continue; }
      if (t < 4) { // a rock, half sunk
        const sc = (0.25 + 1.05 * R(i, k, 3)) * (R(i, k, 4) < 0.1 ? 2 : 1) * (kd === 1 ? 0.7 : 1);
        rseed(i * 100 + k); put(i, k, x, y + sc * 0.2, z, sc, qRand(), 1, R(i, k, 5), 0);
      } else {
        const coralish = t === 7 || t === 8, lift = coralish ? 0.9 : 1.1; let ux = nx, uy = ny + lift, uz = nz; const l = hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
        const sc = coralish ? 0.7 + 1.5 * R(i, k, 3) : (0.5 + 0.9 * R(i, k, 3)) * (R(i, k, 4) < 0.15 ? 1.8 : 1);
        const q = qMul(qFromY(ux, uy, uz), qAxis(0, 1, 0, R(i, k, 5) * TAU));
        put(i, k, x - ux * 0.1 * sc, y - uy * 0.1 * sc, z - uz * 0.1 * sc, sc, q, coralish ? 5 : 4, fract(sd + (R(i, k, 6) - 0.5) * 0.06), 0);
      }
    }
  }
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), sph = new THREE.Sphere();
  let propTris = 0, propN = 0;
  function updateProps(camera) {
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < NC; i++) {
      const kx = floor((cx - slotXZ[i * 2]) / B + 0.5), kz = floor((cz - slotXZ[i * 2 + 1]) / B + 0.5);
      if (kx === cell[i * 2] && kz === cell[i * 2 + 1]) continue;
      cell[i * 2] = kx; cell[i * 2 + 1] = kz; fillSlot(i, kx, kz);
    }
    frustum.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const farR = uRockFar.value, farG = uGardenFar.value, l0 = tier > 1 ? 0.5 : 1;
    for (const lods of lists) for (const L of lods) L.n = 0;
    for (let i = 0; i < NC; i++) {
      if (!slotOn[i]) continue;
      const sx = slotPos[i * 2] - cx, sz = slotPos[i * 2 + 1] - cz, far = kindOf(i) === 1 ? farG : farR;
      if (sx * sx + sz * sz > (far + 9) * (far + 9)) continue;
      for (let k = 0; k < PER; k++) {
        const o = (i * PER + k) * 12, sc = pd[o + 3]; if (!sc) continue;
        const t = ptype[i * PER + k], x = pd[o], y = pd[o + 1], z = pd[o + 2], d = hypot(x - cx, y - cy, z - cz);
        if (d > (t < 4 ? farR : farG)) continue;
        sph.center.set(x, y, z); sph.radius = sc * 1.7 + 0.5; if (!frustum.intersectsSphere(sph)) continue;
        const lods = lists[t], L = lods[lods.length === 1 ? 0 : d < (10 + 9 * sc) * l0 ? 0 : d < 38 + 24 * sc ? 1 : 2], a = L.a, w = L.n++ * 12;
        for (let j = 0; j < 12; j++) a[w + j] = pd[o + j];
      }
    }
    propTris = 0; propN = 0;
    for (const lods of lists) for (const L of lods) {
      L.mesh.visible = L.n > 0; L.ig.instanceCount = L.n; propTris += L.n * L.tris; propN += L.n;
      if (L.n) { L.buf.clearUpdateRanges(); L.buf.addUpdateRange(0, L.n * 12); L.buf.needsUpdate = true; }
    }
  }

  // the big rocks near a point, as spheres the duck cannot swim through (written into `out`, which is reused)
  function solidsNear(x, y, z, reach, out, from) {
    let n = from;
    for (let i = 0; i < NC; i++) {
      if (!slotOn[i]) continue;
      const sx = slotPos[i * 2] - x, sz = slotPos[i * 2 + 1] - z; if (sx * sx + sz * sz > (reach + 12) * (reach + 12)) continue;
      for (let k = 0; k < PER; k++) {
        const o = (i * PER + k) * 12, sc = pd[o + 3]; if (sc < 1.0 || ptype[i * PER + k] > 3) continue;
        const dx = pd[o] - x, dy = pd[o + 1] - y, dz = pd[o + 2] - z, rr2 = reach + sc; if (dx * dx + dy * dy + dz * dz > rr2 * rr2) continue;
        const s = out[n] || (out[n] = { x: 0, y: 0, z: 0, r: 0 }); s.x = pd[o]; s.y = pd[o + 1]; s.z = pd[o + 2]; s.r = sc * 0.78; n++;
      }
    }
    out.length = n; return out;
  }

  // ---- point slots (schools, mantas, vents): a tiny float texture of "where is slot i now"
  function pointSlots(n, tile, seed, place, fix) { // sea pass
    const xz = new Float32Array(n * 2), c = new Int32Array(n * 2).fill(1 << 30), data = new Float32Array(n * 4);
    const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.FloatType); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
    rseed(seed); for (let i = 0; i < n * 2; i++) xz[i] = rnd() * tile;
    if (fix) fix.forEach((v, i) => { xz[i] = ((v % tile) + tile) % tile; }); // sea pass (slots set by hand, as x0, z0, x1, z1...)
    return { tex, data, n, update(cx, cz) {
      let d = false;
      for (let i = 0; i < n; i++) {
        const kx = floor((cx - xz[i * 2]) / tile + 0.5), kz = floor((cz - xz[i * 2 + 1]) / tile + 0.5);
        if (kx === c[i * 2] && kz === c[i * 2 + 1]) continue;
        c[i * 2] = kx; c[i * 2 + 1] = kz; d = true;
        place(i, xz[i * 2] + kx * tile, xz[i * 2 + 1] + kz * tile, data, i * 4, ihash(kx + i * 7, kz - i * 3, seed));
      }
      if (d) tex.needsUpdate = true;
    } };
  }
  const instGeo = (g, attrs, n) => {
    const ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; for (const k of ['position', 'normal', 'aux']) if (g.attributes[k]) ig.setAttribute(k, g.attributes[k]);
    for (const k in attrs) ig.setAttribute(k, new THREE.InstancedBufferAttribute(attrs[k].a, attrs[k].n));
    ig.instanceCount = n; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); return ig;
  };
  // fish: schools of 40-90 circling a point, a few metres over the ground or high in the water
  const NS0 = tier > 1 ? 10 : tier ? 16 : 22, NSN = tier > 1 ? 2 : tier ? 3 : 4, NSCH = NS0 + NSN, PERSCH = tier > 1 ? 45 : tier ? 70 : 90; // sea pass (NSN small schools kept near the swimmer)
  const schools = pointSlots(NSCH, 300, 31, (i, x, z, d, o, u) => {
    if (i >= NS0) return; // sea pass (placed by nearSchools)
    const y = terrain(x, z) + pitDrop(x, z), ok = TO[4] < 0.02 && y < -14; // over the pit, not down in it
    d[o] = x; d[o + 1] = ok ? min(y + 4 + (i % 3) * 7 + 6 * u, -5) : 0; d[o + 2] = z; d[o + 3] = ok ? 9 + 16 * fract(u * 7.1) : 0;
  });
  const fishV = { seen: new Uint8Array(NSCH), geo: null, b: null, s: null, every: false };   // (every: tests, all of them as before)
  {
    const n = NSCH * PERSCH, b = new Float32Array(n * 4), s = new Float32Array(n); rseed(32); schools.b = b; schools.per = PERSCH; fishV.b = b; fishV.s = s;
    for (let i = 0; i < NSCH; i++) { const dir = rnd() < 0.5 ? 1 : -1, sz = rr(0.4, 0.62), ss = rnd(), sp = rr(1.4, 2.3); for (let k = 0; k < PERSCH; k++) { const j = i * PERSCH + k; b[j * 4] = rnd(); b[j * 4 + 1] = dir * sp / 16; b[j * 4 + 2] = sz; b[j * 4 + 3] = ss; s[j] = i; } }
    for (let j = NS0 * PERSCH; j < n; j++) { const i = s[j] - NS0; b[j * 4 + 1] *= 1.4; b[j * 4 + 2] = 0.3 + 0.015 * i; b[j * 4 + 3] = (i + 0.5) / NSN; } // sea pass: small, quick, bright
    const m = new THREE.Mesh(fishV.geo = instGeo(MS.toGeometry(MS.fish()), { iB: { a: new Float32Array(n * 4), n: 4 }, iSlot: { a: new Float32Array(n), n: 1 } }, 0), worldMaterial({ vert: V_FISH, frag: F_FISH, uniforms: { uSlots: { value: schools.tex } }, side: THREE.DoubleSide }));
    fishV.geo.attributes.iB.setUsage(THREE.DynamicDrawUsage); fishV.geo.attributes.iSlot.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; group.add(m);
  }
  // a school's fish stay within its radius and 13 m of its circle (their own wander, the scatter, their size)
  function viewFish(camera) {
    const d = schools.data, cp = camera.position, V = fishV; let ch = false;
    frustum.setFromProjectionMatrix(pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (let i = 0; i < NSCH; i++) {
      const o = i * 4; let v = 0;
      if (V.every) v = 1;
      else if (d[o + 3] > 0) {
        sph.center.set(d[o], d[o + 1], d[o + 2]); sph.radius = d[o + 3] + 15;
        v = (i < NS0 || sph.center.distanceTo(cp) < 60) && frustum.intersectsSphere(sph) ? 1 : 0;
      }
      if (v !== V.seen[i]) { V.seen[i] = v; ch = true; }
    }
    if (!ch) return;
    const gb = V.geo.attributes.iB, gs = V.geo.attributes.iSlot, A = gb.array, S = gs.array; let m = 0;
    for (let i = 0; i < NSCH; i++) {
      if (!V.seen[i]) continue;
      for (let k = 0; k < PERSCH; k++) { const j = i * PERSCH + k; A[m * 4] = V.b[j * 4]; A[m * 4 + 1] = V.b[j * 4 + 1]; A[m * 4 + 2] = V.b[j * 4 + 2]; A[m * 4 + 3] = V.b[j * 4 + 3]; S[m] = V.s[j]; m++; }
    }
    V.geo.instanceCount = m;
    for (const [at, k] of [[gb, 4], [gs, 1]]) { at.clearUpdateRanges(); at.addUpdateRange(0, max(m, 1) * k); at.needsUpdate = true; }
  }
  // mantas: big slow circles in mid water
  const NMAN = tier > 1 ? 4 : 8, uGold = { value: -1 };
  const mantas = pointSlots(NMAN, 360, 41, (i, x, z, d, o, u) => {
    if (i === uGold.value) uGold.value = -1; // (the golden one swims off with its slot)
    const y = terrain(x, z), ok = TO[4] < 0.02 && y < -24 && TO[3] < 0.5;
    d[o] = x; d[o + 1] = ok ? -9 - 14 * u : 0; d[o + 2] = z; d[o + 3] = ok ? 16 + 30 * fract(u * 5.3) : 0;
  });
  {
    const b = new Float32Array(NMAN * 4), s = new Float32Array(NMAN); rseed(42); mantas.b = b;
    for (let i = 0; i < NMAN; i++) { b[i * 4] = rnd() * TAU; b[i * 4 + 1] = (rnd() < 0.5 ? 1 : -1) * rr(0.05, 0.085); b[i * 4 + 2] = rr(3.4, 5.6); b[i * 4 + 3] = rnd(); s[i] = i; }
    const m = new THREE.Mesh(instGeo(MS.toGeometry(MS.manta()), { iB: { a: b, n: 4 }, iSlot: { a: s, n: 1 } }, NMAN), worldMaterial({ vert: V_MANTA, frag: F_MANTA, uniforms: { uSlots: { value: mantas.tex }, uGold }, side: THREE.DoubleSide }));
    m.frustumCulled = false; group.add(m);
  }
  // bubble vents
  const quad = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); return g; };
  const PRE = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation };
  const NVENT = tier > 1 ? 18 : tier ? 36 : 48, PERV = tier > 1 ? 50 : tier ? 100 : 130; // sea pass
  const vents = pointSlots(NVENT, 240, 51, (i, x, z, d, o, u) => {
    const y = terrain(x, z), ok = TO[4] < 0.02 && y < -10 && pitDist(x, z) > PIT.r2;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = ok && (u < 0.9 || i < 4) ? -y - 0.2 : 0; // sea pass
  }, [10, -13, -8, -10, 24, 14, -25, 9]); // sea pass (4 vents around the start: two in its first view, either side of the guide ring)
  {
    const n = NVENT * PERV, a = new Float32Array(n * 4), b = new Float32Array(n * 4), s = new Float32Array(n); rseed(52);
    for (let j = 0; j < n; j++) { const sz = rnd() < 0.3 ? rr(0.1, 0.3) : rr(0.035, 0.09); a[j * 4] = rr(-0.3, 0.3); a[j * 4 + 2] = rr(-0.3, 0.3); a[j * 4 + 3] = sz; b[j * 4] = rnd(); b[j * 4 + 1] = rr(1.1, 2.4) * (0.6 + sz * 3); b[j * 4 + 3] = rr(0.05, 0.16); s[j] = floor(j / PERV); } // sea pass
    // one vent in five (one of them by the start) breathes out clusters of 5 big wobbly bubbles that rise together // sea pass
    for (let j = 0; j < n; j++) { const v = floor(j / PERV), c = floor((j % PERV) / 5); if (v % 5 !== 1) continue; const an = rnd() * TAU, r = rr(0.1, 0.6); a[j * 4] = cos(an) * r; a[j * 4 + 2] = sin(an) * r; a[j * 4 + 3] = rr(0.08, 0.24); b[j * 4] = ihash(v, c, 7) + rnd() * 0.01; b[j * 4 + 1] = (1.1 + 0.6 * ihash(v, c, 8)) * rr(0.96, 1.04); b[j * 4 + 3] = rr(0.14, 0.26); } // sea pass
    const m = new THREE.Mesh(instGeo(quad(), { iA: { a, n: 4 }, iB: { a: b, n: 4 }, iSlot: { a: s, n: 1 } }, n), worldMaterial({ vert: V_BUB, frag: F_BUB, uniforms: { uSlots: { value: vents.tex }, ...camU }, ...PRE }));
    m.frustumCulled = false; m.renderOrder = 15; group.add(m);
  }
  // the duck's bubble trail
  const NTR = tier > 1 ? 220 : 520, trA = new Float32Array(NTR * 4), trB = new Float32Array(NTR * 4).fill(-1e3);
  const trGeo = instGeo(quad(), { iA: { a: trA, n: 4 }, iB: { a: trB, n: 4 } }, NTR);
  trGeo.attributes.iA.setUsage(THREE.DynamicDrawUsage); trGeo.attributes.iB.setUsage(THREE.DynamicDrawUsage);
  const trail = new THREE.Mesh(trGeo, worldMaterial({ vert: V_TRAIL, frag: F_BUB, uniforms: camU, ...PRE }));
  trail.frustumCulled = false; trail.renderOrder = 16; group.add(trail);
  let trHead = 0, trAcc = 0;
  function emit(x, y, z, size, dx, dz) {
    const o = trHead * 4; trA[o] = x; trA[o + 1] = y; trA[o + 2] = z; trA[o + 3] = size;
    trB[o] = G.uTime.value; trB[o + 1] = Math.random(); trB[o + 2] = dx; trB[o + 3] = dz;
    trHead = (trHead + 1) % NTR; trGeo.attributes.iA.needsUpdate = true; trGeo.attributes.iB.needsUpdate = true;
  }
  // a burst (a splash, a pickup)
  function burst(x, y, z, n, spread, size) { for (let i = 0; i < n; i++) emit(x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.5) * spread, z + (Math.random() - 0.5) * spread, size * (0.4 + Math.random()), (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3); }

  // ---- set pieces: the wreck and the stone whale tail, standing where the quest wants them
  const setPieces = [];
  function addSetPiece(kind, x, z, yaw) {
    const g = MS.toGeometry(kind === 'ship' ? MS.ship() : MS.fluke());
    const y = terrain(x, z), ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; for (const k of ['position', 'normal', 'aux']) ig.setAttribute(k, g.attributes[k]);
    const q = kind === 'ship' ? qMul(qAxis(0, 1, 0, yaw), qMul(qAxis(0, 0, 1, -0.1), qAxis(1, 0, 0, 0.32))) : qMul(qAxis(0, 1, 0, yaw), qMul(qAxis(0, 0, 1, 0.16), qAxis(1, 0, 0, -0.3)));
    const yy = kind === 'ship' ? y + 6.5 : y - 0.6;
    ig.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array([x, yy, z, 1]), 4)); ig.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(q), 4));
    ig.setAttribute('iC', new THREE.InstancedBufferAttribute(new Float32Array([kind === 'ship' ? 3 : 2, kind === 'ship' ? 0.5 : 0.3, 1, 0]), 4));
    ig.instanceCount = 1; ig.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, yy, z), 60);
    const m = new THREE.Mesh(ig, worldMaterial({ vert: V_SOLID, frag: F_SOLID, uniforms: { uPropFar: { value: 1e5 } }, side: kind === 'ship' ? THREE.DoubleSide : THREE.FrontSide }));
    group.add(m); setPieces.push({ kind, x, y: yy, z, yaw, mesh: m });
    return setPieces[setPieces.length - 1];
  }

  // sea pass: the small schools stay near the swimmer, at its depth: when one is left far behind (or far above or below)
  // it moves ahead of the camera, beyond 60 m, and fades in as the duck comes (at the start: round the duck, close)
  const nearCam = [0, 1e9, 0]; let settle = 0;
  function nearSchools(cp, me, dt) {
    const d = schools.data; let ch = false;
    if (Math.abs(cp.x - nearCam[0]) + Math.abs(cp.y - nearCam[1]) + Math.abs(cp.z - nearCam[2]) > 40) settle = 2; // (a jump: a new start, a warp: for 2 s they may appear right there)
    nearCam[0] = cp.x; nearCam[1] = cp.y; nearCam[2] = cp.z; settle -= dt;
    for (let k = 0; k < NSN; k++) {
      const o = (NS0 + k) * 4, dx = d[o] - cp.x, dz = d[o + 2] - cp.z;
      if (cp.y > -3) { if (d[o + 3] > 0) { d[o + 3] = 0; ch = true; } continue; }
      const dd = dx * dx + dz * dz, first = settle > 0;
      if (d[o + 3] > 0 && dd < (first ? 32 * 32 : 72 * 72) && Math.abs(d[o + 1] - cp.y) < (first ? 10 : 28)) continue;
      const a = first ? Math.random() * TAU : Math.atan2(-me[10], -me[8]) + (Math.random() - 0.5) * 1.3, r = first ? 8 + 10 * Math.random() : 62 + 8 * Math.random();
      const x = cp.x + cos(a) * r, z = cp.z + sin(a) * r, fl = terrain(x, z) + pitDrop(x, z);
      if (TO[4] > 0.02 || fl > -10) continue;
      d[o] = x; d[o + 1] = min(max(cp.y + (Math.random() - 0.5) * 6, fl + 5), -4); d[o + 2] = z; d[o + 3] = 4.5 + 3.5 * Math.random(); ch = true;
    }
    if (ch) schools.tex.needsUpdate = true;
  }

  // the sonar (src/game/sonar.js) wakes what lives near the duck: the small schools come round it, and in deep water a
  // manta's slot comes to circle close by, now and then as the rare golden one
  function wake(p, gold, dir) { // (dir: the way the duck faces, an angle in x, z: what wakes, wakes ahead of it)
    const d = schools.data, m = mantas.data, fl = (x, z) => terrain(x, z) + pitDrop(x, z);
    for (let k = 0; k < NSN; k++) {
      const o = (NS0 + k) * 4, a = dir + (Math.random() - 0.5) * 2, r = 12 + 18 * Math.random(), x = p.x + cos(a) * r, z = p.z + sin(a) * r, f = fl(x, z);
      if (TO[4] > 0.02 || f > -7) continue;
      d[o] = x; d[o + 1] = min(max(p.y + (Math.random() - 0.5) * 6, f + 3), -3); d[o + 2] = z; d[o + 3] = 4.5 + 3.5 * Math.random(); schools.tex.needsUpdate = true;
    }
    let i = 0, far = -1;
    for (let k = 0; k < NMAN; k++) { const e = m[k * 4 + 3] > 0 ? hypot(m[k * 4] - p.x, m[k * 4 + 2] - p.z) : 1e9; if (e > far) { far = e; i = k; } }
    if (far < 90) return; // (one already circles close by)
    const a = dir + (Math.random() - 0.5) * 1.2, x = p.x + cos(a) * 32, z = p.z + sin(a) * 32, f = fl(x, z); if (TO[4] > 0.02 || f > -16) return;
    const o = i * 4; // (its circle, 16 m round a point 32 m ahead, never comes nearer than about 16 m to where the duck is)
    m[o] = x; m[o + 1] = min(max(p.y, f + 7), -5); m[o + 2] = z; m[o + 3] = 16; mantas.tex.needsUpdate = true;
    if (gold) uGold.value = i;
  }
  // which of them are near p (the Journal): 'fish' (a school), 'manta', 'goldmanta'
  function near(p, reach, out = []) {
    const d = schools.data, m = mantas.data, b = mantas.b, t = G.uTime.value;
    for (let i = 0; i < NSCH; i++) if (d[i * 4 + 3] > 0 && hypot(d[i * 4] - p.x, d[i * 4 + 1] - p.y, d[i * 4 + 2] - p.z) < reach + d[i * 4 + 3]) { out.push('fish'); break; }
    for (let i = 0; i < NMAN; i++) {
      const o = i * 4, R = m[o + 3], ta = t * b[o + 1] + b[o]; if (R <= 0) continue;
      if (hypot(m[o] + R * cos(ta) - p.x, m[o + 1] - p.y, m[o + 2] + 0.75 * R * sin(ta) - p.z) < reach) out.push(i === uGold.value ? 'goldmanta' : 'manta');
    }
    return out;
  }

  function update(dt, camera, P) {
    const cp = camera.position, under = cp.y < 0;
    group.visible = cp.y < 40;
    if (!group.visible) return;
    uRockFar.value = 150 * G.uDet.value; uGardenFar.value = (tier > 1 ? 60 : 85) * G.uDet.value;
    updateProps(camera); schools.update(cp.x, cp.z); mantas.update(cp.x, cp.z); vents.update(cp.x, cp.z);
    nearSchools(cp, camera.matrixWorld.elements, dt); // sea pass
    viewFish(camera);
    // the trail: more bubbles the faster the duck goes
    if (P && P.pos.y < -0.3 && P.mode !== 'walk') {
      trAcc += dt * (P.speed * 1.6 + 60 * P.boost);
      const n = min(floor(trAcc), 12); trAcc -= floor(trAcc);
      for (let i = 0; i < n; i++) {
        const k = Math.random();
        emit(P.pos.x - P.fwd.x * (0.6 + k * P.speed * dt) + (Math.random() - 0.5) * 0.5, P.pos.y - P.fwd.y * 0.6 + (Math.random() - 0.5) * 0.5, P.pos.z - P.fwd.z * (0.6 + k * P.speed * dt) + (Math.random() - 0.5) * 0.5,
          0.04 + 0.1 * Math.random() * (0.5 + P.boost), P.vel.x * 0.08, P.vel.z * 0.08);
      }
    }
  }
  return { group, update, wake, near, uGold, view: viewFish, emit, burst, addSetPiece, setPieces, solidsNear, stats: () => ({ propTris, propN }), dbg: { schools, mantas, vents, slotPos, slotOn, kindOf, NC, fish: fishV, viewFish } };
}
