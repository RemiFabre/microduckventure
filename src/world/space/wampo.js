import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, DEPTH_GLSL, KM } from './common.js';
import { BODY_VERT } from './bodies.js';
import { lakeRadius } from './surface.js';
import { makeMesher, meshTop, dogTop, breathW, DOG } from './dog.js';
import { LAKE_GLSL } from './lakewater.js';
import { createDragon } from './dragon.js';
import { createFlyers } from './flyers.js';
import { createUnder } from './under.js';
import { createGiants } from './sleepers.js';
import { createReachy } from './reachy.js';
import { PET_GLSL, PET_VERT, PET_FRAG, petUniforms, createDogPet } from './dogpet.js';
import { createSecretMesh } from './wampo_secret.js';
import { pondSD, pondTexture, pondFrame, POND_HALF } from './ponds.js';
import { createMist } from './mist.js';
import { createFalls } from './falls.js';

const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
export const DOG_SIZE = 560;      // metres to one unit of dog.js: 2.4 km from nose to tail, 430 m high at the withers; it fills half of its lake's width
export const SHELL = 5000;        // the cloud floats this high over the ground (m)
const BREATH = 0.022;             // how far the chest rises with a breath (units of dog.js), one breath in 5.5 s
const breath = (t) => 0.5 - 0.5 * Math.cos(t * 1.14);

// ---------------------------------------------------------------- the cloud round the world, and its sky from below
const F_SHELL = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${DEPTH_GLSL}${OUT}
in vec3 vRay;
uniform vec4 uBody;      // the world's centre from the camera, the shell's radius
uniform vec4 uShell;     // x = the camera's height above the shell (m; below 0: under it), y = how open it is (0..1), z = the world's radius
uniform vec3 uMoonD;     // where the place's pale moon hangs (the universe's axes)
vec3 triW(vec3 n) { vec3 w = abs(n); w *= w; w *= w; return w / (w.x + w.y + w.z); }
vec4 tri(vec3 p, vec3 w) { return texture(uMap, p.zy) * w.x + texture(uMap, p.xz) * w.y + texture(uMap, p.xy) * w.z; }
void main() {
  vec3 rd = normalize(vRay), oc = -uBody.xyz;
  float b = dot(oc, rd), r = uBody.w, dc = length(oc);
  vec3 perp = oc - b * rd; float dp = length(perp), h2 = r * r - dp * dp;
  vec4 fq = vec4(-uFQ.xyz, uFQ.w);
  vec3 sunU = qrot(fq, uSun);
  if (uShell.x > 0.) {
    // from outside: a ball of cloud. Closed, it is whole; open, it parts into banks with the world showing between
    float cov = sat(.5 + (r - dp) / max(fwidth(dp), 1e-3));
    if (cov <= 0. || b >= 0.) discard;
    float t = -b - sqrt(max(h2, 0.));
    vec3 n = normalize(qrot(fq, oc + rd * t)), w = triW(n);
    float drift = uTime * .0012;
    vec4 c1 = tri(n * .41 + vec3(drift, .13, .3), w), c2 = tri(n * 1.37 - vec3(.2, drift * 2., 0.), w), c3 = tri(n * 4.3 + vec3(.5, .1, drift), w);
    float bank = c1.b * .5 + c2.b * .33 + c3.b * .17;
    float al = mix(1., ss(.56, .72, bank) * .85, uShell.y) * ss(0., 2500., uShell.x);   // (open: a few banks, the meadows and the lake between them)
    float ndl = dot(n, sunU), lit = .16 + .84 * sat(ndl * .8 + .32);
    vec3 col = mix(vec3(.40, .50, .74), vec3(.82, .84, .88), sat((bank - .3) * 3.2)) * (SUNC * 1.35 * lit + vec3(.05, .06, .09));
    col += vec3(1., .80, .52) * (.30 + .12 * sin(uTime * .5)) * (1. - uShell.y) * ss(.52, .30, bank);   // closed, a warm light glows in its folds
    col += vec3(1., .9, .8) * .5 * pow(sat(1. - dot(n, -qrot(fq, rd))), 2.5) * sat(ndl + .4);
    al *= cov * mix(1., ss(uShell.z + .25 * (r - uShell.z), uShell.z, dp), uShell.y);   // (open: no banks past the ground's edge, a ring of flecks from far)
    if (al < .004) discard;
    // behind thin cloud the ground keeps its own depth (the world's ball, a hair nearer); past its edge, the stars show
    float bw = uShell.z, hw = bw * bw - dp * dp;
    gl_FragDepth = al > .5 ? depthAt(rd * squeeze(t)) : hw > 0. ? depthAt(rd * squeeze((-b - sqrt(hw)) * .97)) : 1.;
    fragColor = vec4(min(throughAir(col, rd), vec3(40.)), 1.) * al;
    return;
  }
  // from under it: the sky of the place. Pale at the horizon, blue above, soft banks of cloud; it thins out towards
  // the night side, and what is beyond (the giant) shows through it like the moon by day
  if (h2 <= 0.) discard;
  float t2 = -b + sqrt(h2);
  vec3 rdu = qrot(fq, rd), up = normalize(qrot(fq, oc)), n = normalize(qrot(fq, oc + rd * t2)), w = triW(n);
  float el = dot(rdu, up), day = ss(-.12, .22, dot(up, sunU)), drift = uTime * .0012;
  vec3 sky = mix(vec3(.66, .86, 1.16), vec3(.22, .47, .96), pow(sat(el * 1.1 + .02), .6));
  sky = mix(sky, vec3(1.16, 1.0, .98), .3 * ss(.10, -.02, el));                      // a blush right on the horizon
  sky += vec3(1., .8, .55) * (.35 * pow(max(dot(rdu, sunU), 0.), 24.) + 1.5 * pow(max(dot(rdu, sunU), 0.), 700.));
  // its moon: pale, large, its bright edge towards the sun
  float md = dot(rdu, uMoonD), disc = ss(.99905, .99925, md);
  vec3 across = normalize(rdu - uMoonD * md), toSun = normalize(sunU - uMoonD * dot(sunU, uMoonD));
  sky += vec3(.95, .96, 1.) * (disc * (.10 + .5 * ss(-.35, .55, dot(across, toSun) * sqrt(max(1. - md * md, 0.)) / .0436)) + .05 * ss(.9975, .9995, md));
  vec4 c1 = tri(n * 2.6 + vec3(drift, 0., .3), w), c2 = tri(n * 9.3 - vec3(0., drift * 2., 0.), w);
  float bank = ss(.57, .76, c1.b * .7 + c2.b * .3) * ss(-.02, .2, el);
  vec3 col = mix(sky, mix(vec3(1.04, .93, .90), vec3(1.05, 1.03, 1.02), ss(.0, .5, el)) * (.80 + .28 * c2.b), bank * .9);   // the banks blush near the horizon
  col *= 1.22;                                                                          // (it is laid over the black of space: a little more light)
  float al = day * mix(.93, .80, ss(.1, .9, el)) * ss(0., 1800., -uShell.x);
  al = max(al, max(bank, disc) * day * .93 * ss(0., 1800., -uShell.x));
  if (al < .004) discard;
  gl_FragDepth = al > .5 ? .9999999 : 1.;
  fragColor = vec4(col, 1.) * al;
}`;

// ---------------------------------------------------------------- the dog's fur
const DOG_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
uniform vec3 uAt;        // its place (the water under its middle), from the camera, in the game's axes
uniform vec3 uX, uY, uZ; // its axes (right, up, nose), in the game's
uniform vec4 uDog;       // its size (m per unit), its breath 0..1, an ear's flick -1..1, how much it bends with the round water (per unit, squared)
out vec3 vL; out vec3 vWp; out vec3 vN;
${PET_GLSL}${PET_VERT}
void main() {
  vec3 p = position, n = normal;
  float a = (p.z - .45) / .85, b = p.x / .7, c = (p.y - .35) / .5;
  p.y += ${BREATH.toFixed(3)} * uDog.y * exp(-(a * a + b * b + c * c) * 1.2) * step(.02, p.y);   // (straight up, as ground() lifts the walker)
  // an ear flicks now and then (the one on its x < 0 side: the one seen from the beach, by its secret)
  float ear = ss(.10, .0, length((p - vec3(-.37, .26, 1.72)) * vec3(2.2, 1., 1.3)) - .22) * step(p.x, 0.);
  p.x += ear * uDog.z * .05 * (.5 - p.y) * 2.; p.y += ear * abs(uDog.z) * .02;
  vL = p;
  petMove(p, n);   // stroked, it moves (dogpet.js); what is painted on it stays where vL says
  p.y -= (p.x * p.x + p.z * p.z) * uDog.w;   // it lies on round water: 2 km long on a world 48 km in radius, its ends would hang 12 m in the air
  vec3 w = uAt + (uX * p.x + uY * p.y + uZ * p.z) * uDog.x;
  vWp = w; vN = uX * n.x + uY * n.y + uZ * n.z;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;
const DOG_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec3 uX, uY, uZ;
uniform vec4 uDog;
uniform vec4 uSkyL;      // the sky's own light on it
in vec3 vL; in vec3 vWp; in vec3 vN;
${PET_GLSL}${PET_FRAG}
float seg(vec3 p, vec3 a, vec3 b) { vec3 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)); }
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), p = vL;
  // the coat: gold, paler under the body, on the feathers of the tail and the legs, darker on the ears
  vec3 alb = mix(vec3(.80, .50, .19), vec3(.95, .76, .46), ss(.38, .05, p.y) * .75);
  alb = mix(alb, vec3(.97, .80, .52), ss(-.9, -1.7, p.z) * .6);
  alb = mix(alb, vec3(.66, .38, .13), ss(.10, .0, length((p - vec3(sign(p.x) * .365, .30, 1.72)) * vec3(2.4, 1., 1.25)) - .2) * .7);
  // fur: strands that run from the nose to the tail and down the flanks, at three sizes (metres on the dog)
  vec3 m = p * uDog.x; vec2 st = vec2(m.x + .6 * m.y * sign(p.x), m.y * .35 - m.z);
  float f1 = texture(uMap, st * vec2(.021, .0032)).g, f2 = texture(uMap, st * vec2(.16, .021) + .37).a, f3 = texture(uMap, st * vec2(1.1, .13) + .11).g;
  float near = 1. - ss(60., 500., d), fur = f1 * .22 + f2 * (.45 + .2 * near) + f3 * .35 * near;   // (the widest strands lighter: 2 km long, they read as wood grain)
  vec2 cb = petComb(p); float comb = cb.x; fur = mix(fur, .86 + .3 * (f3 - .5) * near, abs(comb) * .85);   // where the hand has just passed the coat lies flat, and parts under the fingers (dogpet.js)
  alb *= (.80 + .36 * fur) * (1. + (comb > 0. ? .30 : .14) * comb) * (1. - .46 * cb.y);
  n = normalize(n + (uX * (f2 - .5) + uZ * (f1 - .5) * .5 + uY * (f3 - .5) * near) * (.5 - .3 * abs(comb)));
  // the face: a dark nose, closed eyes, the line of the mouth; pads between the toes
  float nose = ss(.085, .06, length((p - vec3(0., .335, 2.455)) * vec3(1., 1.15, 1.2)));
  // (both lines lie ON the skin now: they were written 5 to 7 hundredths under it, where the blobs melt together, and never showed)
  vec3 pm = vec3(abs(p.x), p.y, p.z);
  float wkr = ss(.3, .75, uPet.x), lid = wkr * (1. - uPet3.x), arc = wkr * uPet3.x * max(0., .022 - 9. * (pm.x - .182) * (pm.x - .182));   // awake and stroked, its closed eyes are two happy arcs
  float eyes = ss(.022, .010, seg(pm + vec3(0., -arc, arc), vec3(.133, .485, 2.066), vec3(.23, .454, 1.996)) - .004 * sin((pm.x - .13) * 32.));
  float mouth = ss(.020, .008, seg(pm, vec3(0., .256, 2.447), vec3(.09, .235, 2.432))) * step(p.y, .3);
  // woken, it opens its eyes (a dark eye and its glint; its lids come down with pleasure), and its tongue shows when it is very happy
  vec3 eo = pm - vec3(.182, .465, 2.037); float wk = ss(.05, .3, lid), lk = 1. / max(lid, .16), open = wk * ss(.060, .044, length(eo * vec3(1., 1.35 * lk, lk)));
  eyes = max(eyes * (1. - wk), open);
  alb = mix(alb, vec3(.035, .03, .03), max(nose, max(eyes * .9, mouth * .75)));
  alb = mix(alb, vec3(.92, .36, .42), ss(.6, .9, uPet2.w) * ss(.085, .06, length((p - vec3(0., .19, 2.42)) * vec3(1., .75, 1.2))));
  // soft light all round it: the sun wraps far round its flanks, the sky fills, the sand and the water light it from under
  float sh = nearShade(vWp) * ss(-.6, .2, dot(n, uSun)), ndl = sat(dot(n, uSun) * .62 + .38);
  vec3 c = alb * (SUNC * 1.5 * ndl * sh + uSkyL.rgb * (uSkyL.w * 1.9 * (.6 + .4 * dot(n, uY))) + vec3(.62, .58, .46) * (.42 * (.5 - .5 * dot(n, uY))) + vec3(.03, .035, .05));
  c += alb * SUNC * (.55 * pow(sat(1. + dot(n, rd)), 2.5) * sh * sat(dot(n, uSun) + .5));       // light caught in the fur at its edge
  c += SUNC * (.5 * nose * sh * pow(max(dot(n, normalize(uSun - rd)), 0.), 40.));                 // a wet nose
  c += alb * SUNC * (.30 * max(comb, 0.) * sh * pow(max(dot(n, normalize(uSun - rd)), 0.), 8.)) + vec3(1.3) * (open * sh * ss(.017, .007, length(eo - vec3(-.010, .020, .012))));
  c *= 1. - uPetS.w * ss(.36, .08, length(p - uPetS.xyz));   // the hand's shadow
  c *= mix(.7, 1., ss(-.02, .045, p.y));                                                          // a little darker where it meets the sand
  fragColor = fin(throughAir(c, rd));
}`;

// ---------------------------------------------------------------- a dream's touches: fish in the air, feathers
// One fish, a unit long, its nose at +z: a body of rings, a forked tail, a back fin, two side fins, two barbels
// (they are a little catfish). aP: which part a vertex is (0 body, 1 tail, 2 fin, 3 barbel). n copies in one mesh,
// each with its own round: aOrb = radius (m), height (m), where on it, how fast (radians a second, signed);
// aKin = length (m), colour 0..1, a phase, how far it bobs (m).
function fishGeometry(n) {
  const P = [], Nn = [], I = [], Pt = [];
  const v = (x, y, z, nx, ny, nz, p) => { P.push(x, y, z); Nn.push(nx, ny, nz); Pt.push(p); return P.length / 3 - 1; };
  const NZ = 12, NA = 10, rad = (u) => 0.03 + Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.75);
  for (let i = 0; i <= NZ; i++) { const u = 0.02 + 0.93 * i / NZ, r = rad(u);
    for (let j = 0; j < NA; j++) { const a = 2 * Math.PI * j / NA, c = Math.cos(a), s = Math.sin(a); v(0.095 * r * c, 0.165 * r * s, 0.5 - u, c * 0.165, s * 0.095, 0.02, 0); } }
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) { const a = i * NA + j, b = i * NA + (j + 1) % NA, c = a + NA, d = b + NA; I.push(a, c, b, b, c, d); }
  const nose = v(0, 0, 0.5, 0, 0, 1, 0); for (let j = 0; j < NA; j++) I.push(nose, j, (j + 1) % NA);
  const tri = (a, b, c, p) => { const A = v(...a, 1, 0, 0, p), B = v(...b, 1, 0, 0, p), C = v(...c, 1, 0, 0, p); I.push(A, B, C); };
  tri([0, 0.035, -0.42], [0, 0, -0.60], [0, 0.23, -0.80], 1); tri([0, -0.035, -0.42], [0, -0.23, -0.80], [0, 0, -0.60], 1); tri([0, 0.035, -0.42], [0, -0.035, -0.42], [0, 0, -0.60], 1);
  tri([0, 0.15, 0.20], [0, 0.26, 0.02], [0, 0.14, -0.14], 2); tri([0, 0.26, 0.02], [0, 0.20, -0.20], [0, 0.14, -0.14], 2);
  tri([0, -0.12, -0.10], [0, -0.20, -0.22], [0, -0.09, -0.26], 2);
  for (const s of [-1, 1]) { tri([s * 0.085, -0.04, 0.20], [s * 0.21, -0.12, 0.06], [s * 0.08, -0.07, 0.07], 2);
    tri([s * 0.03, -0.03, 0.455], [s * 0.035, -0.02, 0.445], [s * 0.10, -0.11, 0.40], 3); }
  const nv = P.length / 3, pos = new Float32Array(n * nv * 3), nrm = new Float32Array(n * nv * 3), pt = new Float32Array(n * nv), orb = new Float32Array(n * nv * 4), kin = new Float32Array(n * nv * 4), idx = new Uint16Array(n * I.length);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < n; k++) {
    const big = k < 3, len = big ? 230 + 170 * rnd() : 50 + 90 * rnd(), R = big ? 3100 + 1500 * rnd() : 1300 + 2000 * rnd(), h = big ? 560 + 560 * rnd() : 90 + 560 * rnd();
    const speed = (big ? 9 : 5 + 5 * rnd()) / R * (rnd() < 0.3 ? -1 : 1), o = [R, h, rnd() * 6.283, speed], q = [len, rnd(), rnd() * 6.283, big ? 30 : 6 + 12 * rnd()];
    pos.set(P, k * nv * 3); nrm.set(Nn, k * nv * 3); pt.set(Pt, k * nv);
    for (let i = 0; i < nv; i++) { orb.set(o, (k * nv + i) * 4); kin.set(q, (k * nv + i) * 4); }
    for (let i = 0; i < I.length; i++) idx[k * I.length + i] = I[i] + k * nv;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('aP', new THREE.BufferAttribute(pt, 1));
  g.setAttribute('aOrb', new THREE.BufferAttribute(orb, 4)); g.setAttribute('aKin', new THREE.BufferAttribute(kin, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  return g;
}
const FISH_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in float aP; in vec4 aOrb; in vec4 aKin;
uniform vec3 uAt; uniform vec3 uX, uY, uZ;
out vec3 vL; out vec3 vWp; out vec3 vN; out vec2 vK;
void main() {
  float ang = aOrb.z + uTime * aOrb.w, sg = sign(aOrb.w);
  vec3 out1 = uX * cos(ang) + uZ * sin(ang), fw = (uZ * cos(ang) - uX * sin(ang)) * sg, rt = cross(uY, fw);
  vec3 p = position, n = normal;
  // it swims: a wave runs down its body, widest at the tail; fins and barbels trail
  float back = .5 - p.z, wv = sin(back * 5.5 - uTime * (1.1 + 60. / aKin.x) + aKin.z), amp = .012 + .11 * back * back;
  p.x += wv * amp * (aP > 2.5 ? 2. : 1.);
  if (aP > 1.5 && aP < 2.5) p.x += sign(position.x) * abs(position.x) * .5 * sin(uTime * 1.3 + aKin.z);
  n.x += -cos(back * 5.5 - uTime * (1.1 + 60. / aKin.x) + aKin.z) * amp * 5.5 * n.z;
  vec3 c = uAt + out1 * aOrb.x + uY * (aOrb.y + aKin.w * sin(uTime * .17 + aKin.z * 3.));
  vec3 w = c + (rt * p.x + uY * p.y + fw * p.z) * aKin.x;
  vL = position; vWp = w; vN = rt * n.x + uY * n.y + fw * n.z; vK = vec2(aKin.y, aP);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;
const FISH_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec3 uY; uniform vec4 uSkyL;
in vec3 vL; in vec3 vWp; in vec3 vN; in vec2 vK;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN) * (gl_FrontFacing ? 1. : -1.), p = vL;
  // a koi's coat: white with patches of one soft colour; a pale belly; clear fins
  float h = vK.x;
  vec3 tone = h < .25 ? vec3(1., .52, .30) : h < .5 ? vec3(1., .66, .72) : h < .75 ? vec3(.55, .78, 1.) : vec3(1., .84, .40);
  float blot = ss(.44, .56, texture(uMap, p.zy * vec2(1.1, 1.7) + h * 9.3).r + .12 * sign(p.x) * texture(uMap, p.zy * 3.1 + h).g);
  vec3 alb = mix(vec3(.93, .92, .90), tone, blot) * mix(1., 1.12, ss(-.02, -.12, p.y));
  float sc = .5 + .5 * sin(p.z * 150.) * sin(p.y * 190. + p.z * 75.);
  alb *= .93 + .1 * sc;
  if (vK.y > .5) alb = mix(tone, vec3(1.), .45 + .25 * sin(p.y * 90. + p.z * 30.));
  float eye = ss(.021, .016, length(vec2(p.y - .035, p.z - .385))) * step(.045, abs(p.x)) * step(vK.y, .5);
  alb = mix(alb, vec3(.03), eye);
  float ndl = sat(dot(n, uSun) * .6 + .4);
  vec3 c = alb * (SUNC * 1.5 * ndl + uSkyL.rgb * (uSkyL.w * (.75 + .25 * dot(n, uY))) + vec3(.03, .035, .05));
  c += SUNC * (.35 * pow(max(dot(n, normalize(uSun - rd)), 0.), 30.) + .25 * eye);
  c += alb * SUNC * (.4 * pow(sat(1. + dot(n, rd)), 3.));
  fragColor = fin(throughAir(c, rd));
}`;
// feathers: n small cards that come down slowly, each in its own place of a box of 220 m that follows the camera
function featherGeometry(n) {
  const pos = new Float32Array(n * 12), sd = new Float32Array(n * 16), idx = new Uint16Array(n * 6);
  let seed = 31; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < n; k++) {
    const s = [rnd(), rnd(), rnd(), rnd()];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((c, i) => { pos.set([c[0], c[1], 0], k * 12 + i * 3); sd.set(s, k * 16 + i * 4); });
    idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  return g;
}
const FEATHER_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 aSeed;
uniform vec3 uX, uY, uZ, uCamL;
out vec2 vUv; out vec3 vWp; out float vS;
void main() {
  const float BOX = 220.;
  // where it is in the lake's own axes (m): it falls 0.7 m a second and sways; the box wraps round the camera
  vec3 q = aSeed.xyz * BOX + vec3(sin(uTime * .31 + aSeed.w * 40.) * 3., -uTime * (.5 + .4 * aSeed.w), cos(uTime * .27 + aSeed.x * 40.) * 3.);
  vec3 rel = mod(q - uCamL + BOX * .5, BOX) - BOX * .5;
  vec3 c = uX * rel.x + uY * rel.y + uZ * rel.z;
  // a card that faces the camera and rocks like a falling leaf
  vec3 fw = normalize(c), rt = normalize(cross(uY, fw)), up = cross(fw, rt);
  float a = sin(uTime * .9 + aSeed.w * 30.) * 1.1 + aSeed.x * 6.283, sz = .55 + .9 * aSeed.z;
  vec2 o = vec2(position.x * cos(a) - position.y * sin(a), position.x * sin(a) + position.y * cos(a)) * sz;
  vec3 w = c + rt * o.x * (.35 + .65 * abs(cos(uTime * .6 + aSeed.y * 20.))) + up * o.y;
  vUv = position.xy; vWp = w; vS = aSeed.y;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;
const FEATHER_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec4 uSkyL;
in vec2 vUv; in vec3 vWp; in float vS;
void main() {
  // the feather's outline: a long leaf, its quill down the middle, a few splits in its vane
  float y = vUv.y * .5 + .5, wd = .36 * pow(sin(3.14159 * pow(y, .8)), .7) * (1. - .2 * y);
  float x = vUv.x - .12 * sin(y * 2.2 + vS * 6.);
  float vane = step(abs(x), wd) * step(.06, y) * step(.25, fract((y + abs(x) * .9) * 9. + vS) + .25 * step(abs(x), wd * .5));
  float quill = step(abs(x), .025) * step(y, .96);
  if (max(vane, quill) < .5) discard;
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3);
  vec3 alb = mix(vec3(.94, .95, .97), vec3(.80, .86, .95), abs(x) / max(wd, .01) * .6) * (.9 + .1 * sin((y + abs(x)) * 90.));
  vec3 c = alb * (SUNC * 1.3 + uSkyL.rgb * uSkyL.w + vec3(.04));
  fragColor = fin(throughAir(c, rd));
}`;

// worlds: index.js's list; big: bodies.js (its sort, and the lake world's own uniforms); L: the layout
export function createWampo({ Q }, U, L, F, big, wd) {
  const V3 = THREE.Vector3, V = wd.lat.volc, m = new V3(V.mx, V.my, V.mz);
  const group = new THREE.Group(); group.name = 'wampo';
  const reachy = createReachy(U, L, Q.tier); group.add(reachy.mesh);
  big.reg({ c: reachy.mid, r: 110 * KM, mesh: reachy.mesh, u: reachy.uBody, own: true });

  // ---- the shell
  const RS = wd.r + SHELL, hull = new THREE.IcosahedronGeometry(1, 0); hull.boundingSphere = new THREE.Sphere(new V3(), 1e12);
  const uShell = { value: new THREE.Vector4(1e6, 0, wd.r, 0) }, uSB = { value: new THREE.Vector4(0, 0, 0, RS) };
  const shell = new THREE.Mesh(hull, worldMaterial({ vert: BODY_VERT, frag: F_SHELL, side: THREE.BackSide, depthTest: true, depthWrite: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
    uniforms: { ...U, uBody: uSB, uAxes: { value: new THREE.Matrix3().multiplyScalar(RS * 1.27) }, uShell, uMoonD: { value: new V3() } } }));
  shell.frustumCulled = false; shell.name = 'wampo shell'; group.add(shell);
  big.reg({ c: wd.c, r: RS, mesh: shell, u: uSB, bias: 1 });

  // ---- the dog: where it lies (the universe): on the lake's axis, its nose 37 degrees off the way to the giant's
  // right, so that from the far shore it is seen from its right side and a little from the front
  const dogO = m.clone().multiplyScalar(V.lake).add(wd.c);
  const f0 = L.reachy.f.clone().addScaledVector(m, -L.reachy.f.dot(m)).normalize(), s0 = new V3().crossVectors(m, f0);
  const dz = f0.clone().multiplyScalar(0.6).addScaledVector(s0, 0.8).normalize(), dx = new V3().crossVectors(m, dz).normalize();   // nose, right
  const S = DOG_SIZE, mid = [(DOG.lo[0] + DOG.hi[0]) / 2, (DOG.lo[2] + DOG.hi[2]) / 2];
  shell.material.uniforms.uMoonD.value.copy(m).multiplyScalar(0.62).addScaledVector(s0, -0.70).addScaledVector(f0, 0.35).normalize();   // to one side, away from the giant
  // ---- in the air: big fish that swim round the lake, and feathers that come down slowly
  // the lake's numbers for every shader that draws in its water (lakewater.js); w: the camera's height above it, each frame
  const uSea = big.uniformsOf('wampo').uSea; uSea.value.set(V.lake - V.Dc + V.Rc, 400, V.lake, 1e6);
  const air = { ...U, uSea, uAt: { value: new V3() }, uX: { value: new V3() }, uY: { value: new V3() }, uZ: { value: new V3() }, uCamL: { value: new V3() },
    uSkyL: { value: new THREE.Vector4(...(wd.look.sky || [0.5, 0.6, 0.8, 0.4])) } };
  const fish = new THREE.Mesh(fishGeometry(11), worldMaterial({ vert: FISH_VERT, frag: FISH_FRAG, side: THREE.DoubleSide, uniforms: air }));
  const feathers = new THREE.Mesh(featherGeometry(56), worldMaterial({ vert: FEATHER_VERT, frag: FEATHER_FRAG, side: THREE.DoubleSide, uniforms: air }));
  for (const o of [fish, feathers]) { o.frustumCulled = false; o.visible = false; group.add(o); }
  const falls = createFalls(air, wd.lat.riv, V, { dogO, dx, dz, m, c: wd.c, lake: V.lake }); group.add(falls.group);   // the waterfalls (falls.js)
  const mist = createMist(air, wd.lat.riv, { dogO, dx, dz, m, c: wd.c, lake: V.lake, feet: falls.feet }); group.add(mist);   // the spray of the rivers' cascades (mist.js)
  fish.name = 'wampo fish'; feathers.name = 'wampo feathers';
  const flyers = createFlyers(air); group.add(flyers); flyers.name = 'wampo flyers';
  const wideU = { uMound: { value: new THREE.Vector4(wd.r, V.Dm, V.Rm, V.lake) }, uBowl: { value: new THREE.Vector2(V.Dc, V.Rc) }, uMid: { value: new THREE.Vector2(mid[0] * S, mid[1] * S) }, uPondT: { value: null }, uPondB: { value: new THREE.Vector4() } };
  // (the rivers, as the ground's picture has them: no tree stands in one)
  { const uu = big.uniformsOf('wampo'), e = uu.uVolE.value, n = new V3().crossVectors(uu.uVolM.value, e); for (const k of ['uRiv', 'uRivN', 'uRivB', 'uRivW', 'uRivT']) wideU[k] = uu[k]; wideU.uRivM = { value: new THREE.Vector4(dx.dot(e), dz.dot(e), dx.dot(n), dz.dot(n)) }; }
  const wide = createFlyers(air, wideU); group.add(wide); wide.name = 'wampo trees and wide flyers';   // blossom trees, bushes and floating animals all over the world   // whales, rays, jellyfish, turtles, paper birds, puffers in the air (flyers.js)
  const dragon = createDragon(air); group.add(dragon.mesh);   // the sky dragon: rare (dragon.js)
  const giants = createGiants(U, F, wd, m, f0); group.add(giants.group);   // the other sleepers, round the world (sleepers.js)
  const deep = createUnder(air, { floorAt, S, V, tier: Q.tier, pond: () => big.uniformsOf('wampo').uPondT.value }); group.add(deep.group);   // what lives in the water (under.js)
  const secret = createSecretMesh(U, { dogO, dx, dz, m, S, lake: V.lake, uSkyL: air.uSkyL }); group.add(secret.group);   // its secret, by the dog's ear (wampo_secret.js)
  // the bar of sand it lies on, for the lake's picture (bodies.js): half sizes along and across the dog, how it is turned
  { const uu = big.uniformsOf('wampo'), e = uu.uVolE.value, e2 = new V3().crossVectors(m, e), c = dogO.clone().addScaledVector(dx, mid[0] * S).addScaledVector(dz, mid[1] * S).sub(dogO);
    uu.uIsle.value.set((DOG.hi[2] - DOG.lo[2]) / 2 * S + 120, (DOG.hi[0] - DOG.lo[0]) / 2 * S + 100, dz.dot(e), dz.dot(e2));
    uu.uIsleC.value.set(c.dot(e), c.dot(e2), 1);
    uu.uPondT.value = pondTexture(THREE); uu.uPondB.value.set(1 / (2 * POND_HALF), 1530, 0, 1); wideU.uPondT.value = uu.uPondT.value; wideU.uPondB.value.copy(uu.uPondB.value); }   // its two ponds (ponds.js)
  const uIsleC = big.uniformsOf('wampo').uIsleC;
  const ud = { ...U, uAt: { value: new V3() }, uX: { value: new V3() }, uY: { value: new V3() }, uZ: { value: new V3() }, uDog: { value: new THREE.Vector4(S, 0, 0, 0) },
    uSkyL: { value: new THREE.Vector4(...(wd.look.sky || [0.5, 0.6, 0.8, 0.4])) }, ...petUniforms() };
  const pet = createDogPet({ U, F, ud, dogO, dx, m, dz, S, bend: S / (2 * V.lake), group });   // the hand that strokes it (dogpet.js)
  let dog = null, mesher = null, nrmAt = 0, built = null, skin = null;
  // the top of the dog under (x, z) (units of dog.js): the drawn skin once it is made, its field before
  const dogAt = (x, z) => { const h = skin ? skin(x, z) : -1; return h > 0 ? h : dogTop(x, z); };
  function buildDog(budgetMs) {
    const t0 = performance.now();
    if (!mesher) mesher = makeMesher(0.04);
    while (!built && performance.now() - t0 < budgetMs) if (mesher.step()) built = mesher.done();
    if (!built) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(built.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(built.nrm, 3)); g.setIndex(new THREE.BufferAttribute(built.idx, 1));
    g.boundingSphere = new THREE.Sphere(new V3(), 1e12);
    dog = new THREE.Mesh(g, worldMaterial({ vert: DOG_VERT, frag: DOG_FRAG, uniforms: ud })); dog.frustumCulled = false; dog.name = 'wampo dog'; group.add(dog);
    mesher = null; skin = meshTop(built);
  }

  // ---- its back is ground: the height at (x, z) of the game's coordinates, given the lake's own ground there
  const q = new V3();
  const CONE_H = 400, barA = (DOG.hi[2] - DOG.lo[2]) / 2 * S + 120, barB = (DOG.hi[0] - DOG.lo[0]) / 2 * S + 100;
  const barE = (X, Z) => Math.hypot((X - mid[0] * S) / barB, (Z - mid[1] * S) / barA);   // 1 on its waterline (at the lake's middle)
  // the lake's floor at (X, Z): metres from the water's level (under 0; 0.05 on the bar)
  function floorAt(X, Z) {
    const rho2 = X * X + Z * Z, lvl = -rho2 / (2 * V.lake);
    const bowl = (V.Dc - V.lake) - Math.sqrt(Math.max(V.Rc * V.Rc - rho2, 0));
    return Math.max(bowl, Math.min(CONE_H * (1 - barE(X, Z)), lvl + 0.05)) - lvl;
  }
  const RL2 = lakeRadius(V) ** 2;
  function ground(x, z, g0, TO) {
    let y = g0;
    for (let it = 0; it < 3; it++) {   // (the game's up is not quite the lake's: twice more from where the first try lands)
      F.toUniverse(q.set(x, y, z)).sub(dogO);
      const X = q.dot(dx), Z = q.dot(dz), ly = q.dot(m), lvl = -(X * X + Z * Z) / (2 * V.lake), e = barE(X, Z);
      // (round the ponds, within the bowl, the land is at the water's level: ponds.js)
      // In a pond the floor comes up to its shore (1 m for 2 out from it), so the duck walks out of the water there
      const sdp = X * X + Z * Z < RL2 ? pondSD(Z - mid[1] * S, X - mid[0] * S) : -1e9, land = sdp > 0, slope = sdp > -260;
      const fh = falls.top(X, Z, ly - lvl);   // (the waterfall's shelf of rock: falls.js)
      if (e > 1.6 && !slope && fh < -1e8) return onSleeper(x, z, g0);
      let top = e > 1.6 ? -1e9 : Math.min(CONE_H * (1 - e), lvl + 0.05);
      if (slope) top = Math.max(top, lvl + (land ? Math.min(0.3 + 0.05 * sdp, 1.2) : 0.5 * sdp));   // (on land: a little above the water, so no wave reaches it)
      if (fh > -1e8) top = Math.max(top, lvl + fh);
      const lx = X / S, lz = Z / S;
      if (lx > DOG.lo[0] - 0.5 && lx < DOG.hi[0] + 0.5 && lz > DOG.lo[2] - 0.5 && lz < DOG.hi[2] + 0.5) {
        let h = dogAt(lx, lz);
        // (when the ear flicks, its flap rises and swings out as DOG_VERT moves it: the duck stays on top of it)
        const f = ud.uDog.value.z;
        if (f !== 0 && lx < 0.2) {
          const ew = (x, y) => { const d = Math.hypot((x + 0.37) * 2.2, y - 0.26, (lz - 1.72) * 1.3) - 0.22; return x > 0 ? 0 : d >= 0.1 ? 0 : d <= 0 ? 1 : 1 - (d / 0.1) * (d / 0.1) * (3 - 2 * d / 0.1); };
          const ddx = h > 0 ? ew(lx, h) * f * 0.1 * (0.5 - h) : 0, h1 = dogAt(lx - ddx, lz);
          if (h1 > 0) h = Math.max(h, h1 + ew(lx - ddx, h1) * Math.abs(f) * 0.02);
        }
        if (h > 0) { h += BREATH * breath(G.uTime.value) * breathW(lx, h, lz); top = Math.max(top, lvl + h * S); }
      }
      y += top - ly;
    }
    return y > g0 ? y : g0;
  }
  // The other sleepers are ground too: nobody walks, sails or flies through one, and its back can be walked on. The top
  // of its skin over the place, from the same field its mesh is made of, bent with the world as the mesh is.
  const topOf = (A, lx, lz) => { let y = A.box.hi[1] + 0.05; for (let i = 0; i < 72; i++) { const d = A.D(lx, y, lz); if (d < 0.003) return y; y -= Math.max(d * 0.7, 0.004); if (y < 0) return -1; } return y; };
  function onSleeper(x, z, g0) {
    for (const g of giants.list) {
      const A = g.A, B = A.box, s = A.size;
      F.toUniverse(q.set(x, g0, z)).sub(g.at);
      const lx = q.dot(g.x) / s, lz = q.dot(g.z) / s;
      if (lx < B.lo[0] || lx > B.hi[0] || lz < B.lo[2] || lz > B.hi[2]) continue;
      // (on what is drawn once its mesh is made: sleepers.js g.skin; before, its field)
      const hm = g.skin ? g.skin(lx, lz) : null, h = hm === null ? topOf(A, lx, lz) : 0; if (hm === null && h < 0.01) return g0;
      const rise = (hm === null ? h - s / (2 * wd.r) * (lx * lx + lz * lz) : hm) * s - q.dot(g.up);
      return rise > 0 ? g0 + rise : g0;
    }
    return g0;
  }
  // the slope too (the game's walkers ask for it): O is terrain.js's array, already filled for the lake's ground
  function groundO(x, z, g0, O) {
    const y = ground(x, z, g0);
    if (y > g0 + 1e-4) { const e = 0.6; O[0] = y; O[1] = (ground(x + e, z, g0) - y) / e; O[2] = (ground(x, z + e, g0) - y) / e; }
    return y;
  }

  const v = new V3(), sunG = new V3();
  let open = 0, flick = 0, flickT = 6;
  // each frame once made. st: { open (the game's word: all gems found) }
  function update(dt, camera, camU, time, st, pU) {
    const dW = camU.distanceTo(wd.c), alt = dW - wd.r;
    uSea.value.w = dW - V.lake;
    sunG.copy(G.uSun0.value);
    const fovK = 2 / (camera.projectionMatrix.elements[5] * Math.max(G.uRes.value.y, 1));
    const awake = reachy.update(F, camU, dt, time, st.open, sunG, fovK, 0.34 * Math.max(0, Math.min(1, (RS - dW) / 1800)));
    // the cloud opens as the giant wakes; it is open at once for whoever is already under it (the camera, or the duck: a
    // game come back to at the lake opens with a view from far above the cloud, src/game/intro.js)
    const under = dW < RS - 30 || (st.open && !!pU && pU.distanceTo(wd.c) < RS - 30);
    open = under ? 1 : Math.max(0, Math.min(1, open + (st.open && awake > 0.6 ? dt / 5 : st.open ? 0 : -dt / 3)));
    uShell.value.set(dW - RS, open * open * (3 - 2 * open), wd.r, 0);
    shell.visible = dW < (st.open ? 9e6 : 2.6e6);
    // the dog: worked out within 150 km, shown within 60
    if (!dog && alt < 150e3) buildDog(alt < 20e3 ? 30 : 4);
    if (dog) {
      dog.visible = alt < 60e3;
      if (dog.visible) {
        F.dirToGame(v.copy(dogO).sub(camU)); ud.uAt.value.copy(v);
        F.dirToGame(ud.uX.value.copy(dx)); F.dirToGame(ud.uY.value.copy(m)); F.dirToGame(ud.uZ.value.copy(dz));
        if ((flickT -= dt) < 0) { flickT = 7 + 9 * Math.random(); flick = 1; }
        flick = Math.max(0, flick - dt * 1.6);
        ud.uDog.value.set(S, breath(time), flick > 0 ? Math.sin(flick * 19) * flick : 0, S / (2 * V.lake));
      }
    }
    pet.update(dt, camera, time, pU || camU, !!dog && dog.visible);
    uIsleC.value.z = dog && alt < 60e3 ? sstep(25e3, 55e3, alt) : 1;   // from far the dog is painted on its bar of sand
    giants.update(dt, camU, time, alt);
    fish.visible = alt < 30e3; flyers.visible = wide.visible = mist.visible = falls.group.visible = fish.visible; feathers.visible = alt < SHELL && uSea.value.w > 0;   // (no feathers in the water)
    dragon.update(dt, time, alt);
    if (fish.visible || dragon.mesh.visible) {
      F.dirToGame(v.copy(dogO).sub(camU)); air.uAt.value.copy(v);
      F.dirToGame(air.uX.value.copy(dx)); F.dirToGame(air.uY.value.copy(m)); F.dirToGame(air.uZ.value.copy(dz));
      v.copy(camU).sub(dogO); air.uCamL.value.set(v.dot(dx), v.dot(m), v.dot(dz));
    }
    deep.update(dt, time, alt, st);
    secret.update(F, camU, fovK, time, dt, st.found);
    return { open, awake, shellSolid: !(st.open || under) };
  }
  // a good place to stand: on the beach on the side away from the giant, 60 m from the water, looking at the dog
  const shoreU = pondFrame(V3, wd, V, m, f0, S).beach;   // (the unit direction of the beach, from the world's middle)
  return { group, update, ground, groundO, reachy, dogO, shoreU, falls, RS, fish, flyers, feathers, dragon, giants, under: deep, secret, S, dx, dz, m, Rl: lakeRadius(V), floorAt, uSea, pet, get dog() { return dog; },
    poke() { flick = 1; flickT = 7 + 9 * Math.random(); } };   // (its ear flicks: the one by the secret)
}
