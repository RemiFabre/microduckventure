import * as THREE from 'three';
import { worldMaterial } from '../../core/shaderlib.js';
import { OUT } from './common.js';

const { sin, cos, PI } = Math;

// a unit cylinder (y 0..1, radius 1, NA sides, NR rings) and its top: the garden's things are shaped from it
function tube(NA = 7, NR = 9) {
  const P = [], I = [];
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = 2 * PI * i / NA; P.push(cos(a), j / (NR - 1), sin(a)); }
  for (let j = 0; j + 1 < NR; j++) for (let i = 0; i < NA; i++) { const a = j * NA + i, b = j * NA + (i + 1) % NA; I.push(a, a + NA, b, b, a + NA, b + NA); }
  const top = P.length / 3; P.push(0, 1, 0); for (let i = 0; i < NA; i++) I.push((NR - 1) * NA + i, top, (NR - 1) * NA + (i + 1) % NA);
  return { P, I };
}
// a small fish, a unit long, its nose at +z; aP: 0 body, 1 tail
function fish() {
  const P = [], A = [], I = [], R = [[0.36, 0.07, 0.10, -0.09], [0.12, 0.11, 0.17, -0.15], [-0.12, 0.075, 0.11, -0.10], [-0.32, 0.022, 0.035, -0.03]], NA = 6;
  for (const [z, w, t, b] of R) for (let i = 0; i < NA; i++) { const a = 2 * PI * i / NA; P.push(w * sin(a), (t + b) / 2 + (t - b) / 2 * cos(a), z); A.push(0); }
  for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < NA; i++) { const a = j * NA + i, b = j * NA + (i + 1) % NA; I.push(a, b, a + NA, b, b + NA, a + NA); }
  const n = P.length / 3; P.push(0, 0, 0.5); A.push(0); for (let i = 0; i < NA; i++) I.push(n, (i + 1) % NA, i);
  P.push(0, 0, -0.3, 0, 0.19, -0.56, 0, 0, -0.45, 0, -0.17, -0.55); A.push(1, 1, 1, 1); I.push(n + 1, n + 2, n + 3, n + 1, n + 3, n + 4);
  return { P, A, I };
}
// a jellyfish: its bell (aP.x 0; aP.y how far down it) and five ribbons that trail (aP.x 1; aP.y how far along)
function jelly() {
  const P = [], A = [], I = [], NA = 10, NB = 5;
  for (let j = 0; j < NB; j++) for (let i = 0; i < NA; i++) { const f = (j + 1) / NB * 1.45, a = 2 * PI * i / NA; P.push(sin(f) * cos(a), cos(f) * 0.75, sin(f) * sin(a)); A.push(0, (j + 1) / NB); }
  for (let j = 0; j + 1 < NB; j++) for (let i = 0; i < NA; i++) { const a = j * NA + i, b = j * NA + (i + 1) % NA; I.push(a, a + NA, b, b, a + NA, b + NA); }
  const top = P.length / 3; P.push(0, 0.75, 0); A.push(0, 0); for (let i = 0; i < NA; i++) I.push(i, top, (i + 1) % NA);
  for (let k = 0; k < 5; k++) { const a = 2 * PI * (k + 0.3) / 5, x = 0.55 * cos(a), z = 0.55 * sin(a), b0 = P.length / 3;
    for (let s = 0; s <= 6; s++) { for (const e of [-1, 1]) { P.push(x - e * 0.06 * sin(a), 0, z + e * 0.06 * cos(a)); A.push(1, s / 6); } }
    for (let s = 0; s < 6; s++) { const a0 = b0 + s * 2; I.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); } }
  return { P, A, I };
}
const inst = (base, n, seed = 101) => {
  const g = new THREE.InstancedBufferGeometry(); let s = seed; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  g.setAttribute('position', new THREE.Float32BufferAttribute(base.P, 3)); if (base.A) g.setAttribute('aP', new THREE.Float32BufferAttribute(base.A, base.A.length * 3 === base.P.length ? 1 : 2));
  g.setIndex(base.I); const sd = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) sd[i] = rnd();
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sd, 4)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12); return g;
};

// air: the koi's uniforms (wampo.js); G: under.js's GLSL pieces { LK, PUT, LIGHT, FLOOR }; box: its floor's uniforms;
// pond: { tex: ponds.js's texture, mid: the bar's middle (lake X, Z), half: its half side }; tier: the scenery tier (0 high .. 2 low)
export function createLife(air, G, box, pond, tier) {
  const { LK, PUT, LIGHT, FLOOR } = G, k = [1, 0.65, 0.4][tier | 0];
  const U = { ...air, ...box, uPondT: { value: pond.tex }, uPB: { value: new THREE.Vector4(1 / (2 * pond.half), 1530, pond.mid[0], pond.mid[1]) } };
  const NK = box.uKeep.value.length;
  const PLACE = /* glsl */`
uniform sampler2D uPondT; uniform vec4 uPB;
float pondSD(vec2 q) { return (textureLod(uPondT, vec2(q.y - uPB.w, q.x - uPB.z) * uPB.x + .5, 0.).r - .5) * uPB.y; }   // metres to the shore, under 0 in a pond
vec2 around(vec2 s, float B) { return uCamL.xz + mod(s * B - uCamL.xz + B * .5, B) - B * .5; }
float aroundY(float s, float B) { return uCamL.y + mod(s * B - uCamL.y + B * .5, B) - B * .5; }   // (in height too: things that live in open water stay round the duck's depth)
float lvl(vec2 q) { return -dot(q, q) / (2. * uSea.z); }
vec3 sunL() { vec3 s = vec3(dot(uSun, uX), dot(uSun, uY), dot(uSun, uZ)); return normalize(vec3(s.x * .75, max(s.y, .25), s.z * .75)); }   // the sun's way under the water (bent as it went in)
#define HIDE { gl_Position = vec4(2., 2., 2., 1.); return; }
`;
  const VS = `${LK}${PUT}${FLOOR}${PLACE}`;
  const mat = (vert, frag, more = {}) => worldMaterial({ vert, frag, uniforms: U, defines: { NK }, ...more });
  const PAL = /* glsl */`vec3 pal(float h) { return h < .25 ? vec3(1., .30, .72) : h < .5 ? vec3(.15, .90, .95) : h < .75 ? vec3(1., .62, .18) : vec3(.62, .42, 1.); }`;

  // ---- gardens: tube corals, lantern plants, round brain corals, sea fans; gathered in gardens, a few on their own between
  const GARDEN_VERT = /* glsl */`${VS}
in vec4 aSeed;
out vec3 vWp; out vec3 vN; out vec4 vP; out vec4 vK; out vec2 vUv;
void main() {
  float B = aSeed.w < .4 ? 90. : 280.;
  vec2 q = around(aSeed.xy, B), cell = floor(q / 70.), mid = (cell + .25 + .5 * vec2(h21(cell), h21(cell + 3.7))) * 70.;
  float gard = step(h21(cell + 9.2), .55);
  q = mix(q, mid, .62 * gard);
  vec2 c6 = floor(q / 7.);
  float kind = floor(h21(c6 + 1.3) * 4.), h = h21(c6 + 5.1), hh = h21(c6 * 1.7 + aSeed.z), fy = floorY(q), hp = fy - lvl(q);
  float grow = ss(1., .8, length(q - uCamL.xz) / (B * .5)) * ss(-50., -80., pondSD(q)) * ss(-2.5, -7., hp) * clearOf(q) * max(gard, step(hh, .22));
  if (grow < .03) HIDE
  vec3 p = position; float y = p.y, a = aSeed.z * 31., sz = (.6 + .8 * hh) * grow, H, R, hy; vec2 xz = p.xz; vec3 n;
  vec2 cur = vec2(.8, .6) * sin(uTime * .5 + dot(q, vec2(.03, .05)));
  if (kind < .5) { H = (1.4 + 2.8 * hh) * sz; R = (.35 + .3 * aSeed.w) * sz * (.75 + .5 * y * y * y); hy = y * H; n = vec3(xz.x, .1, xz.y); }
  else if (kind < 1.5) {                 // a thin stalk, a round lamp at its top (the upper half of the rings)
    float b = step(.45, y), t = sat((y - .5) * 2.), Rb = (.45 + .5 * hh) * sz; H = (3. + 6. * hh) * sz;
    R = max(.06 * sz * (1.4 - y), Rb * pow(sin(3.1416 * t), .8) * b); hy = mix(y * 2. * (H - 2. * Rb), H - 2. * Rb + t * 2. * Rb, b);
    n = mix(vec3(xz.x, 0., xz.y), vec3(xz.x * sin(3.1416 * t), -cos(3.1416 * t), xz.y * sin(3.1416 * t)), b);
    xz += cur * .25 * (hy / H) * (hy / H) * H / max(R, .05);
  }
  else if (kind < 2.5) { R = (1. + 1.8 * hh) * sz; H = R * .62; float s = sqrt(max(1. - y * y, 0.)); R *= s * (1. + .06 * sin(a + p.x * 9.)); hy = y * H; n = vec3(xz.x * s, y * 1.6, xz.y * s); }
  else { H = (1.8 + 3. * hh) * sz; R = H * .55 * sin(1.57 * min(y * 1.5, 1.)) + .05; hy = y * H; xz = vec2(p.x * R, p.z * .04) / R; n = vec3(0., 0., 1.); xz += cur * .12 * y * y * H / R; }
  vec3 L = vec3(xz.x * R, hy, xz.y * R);
  float ca = cos(a), sa = sin(a); L.xz = mat2(ca, sa, -sa, ca) * L.xz; n.xz = mat2(ca, sa, -sa, ca) * n.xz;
  L += vec3(q.x, fy - .3, q.y) + vec3(cur.x, 0., cur.y) * (kind > 1.5 && kind < 2.5 ? 0. : .08 * y * y * H);
  vWp = put(L); vN = dirL(normalize(n)); vP = vec4(L, over(L)); vK = vec4(kind, p.y, h, hh); vUv = vec2(p.x, p.y);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
  const GARDEN_FRAG = /* glsl */`${LK}${OUT}${LIGHT}${PAL}
in vec3 vWp; in vec3 vN; in vec4 vP; in vec4 vK; in vec2 vUv;
void main() {
  float d = length(vWp), kind = vK.x, y = vK.y; vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), P = pal(vK.z), alb = P * (.45 + .55 * y), glow = vec3(0.);
  if (dot(n, rd) > 0.) n = -n;
  float pulse = .6 + .4 * sin(uTime * (.6 + .8 * vK.w) + vK.w * 40.);
  if (kind < .5) glow = P * (ss(.84, .99, y) * 2.6 + .35 * y) * pulse;
  else if (kind < 1.5) { float b = step(.45, y); alb = mix(vec3(.20, .45, .24), mix(P, vec3(1.), .3), b); glow = mix(vec3(1., .86, .5), P, .55) * b * (1.6 + 1.4 * pulse); }
  else if (kind < 2.5) { float g = sin(vP.x * 3.3 + 1.7 * sin(vP.z * 2.1)) * sin(vP.z * 3.1 + 1.5 * sin(vP.x * 1.7)); alb *= .65 + .35 * ss(-.3, .3, g); glow = P * (ss(.6, .95, g) * 1.6 + .12) * pulse; }
  else { float v = abs(fract(vUv.x * 4. / (.25 + y) + .5) - .5), c2 = abs(fract(y * 7.) - .5); alb *= .6 + .4 * ss(.03, .09, min(v, c2)); glow = P * (ss(.8, 1., y) * 1.6 + .25) * pulse; }   // (a fan: fine veins out from its foot, and across)
  float up = dot(n, uY); vec3 sun = sunIn(vP.xyz, vP.w, max(d, 40.), up), fill = fillIn(up, vP.w);
  vec3 c = alb * (sun * (.45 + .8 * sat(dot(n, uSun))) + fill) + glow * ss(-2., -12., vP.w);
  fragColor = fin(lakeMedium(c, vWp, vP.w, uY));
}`;

  // ---- schools of fish: each drifts along its own meandering way, or turns round on itself; they part round the duck
  const NS = Math.round(18 * k), PER = 40;
  const FISH_VERT = /* glsl */`${VS}
in float aP; in vec4 aSeed;
out vec3 vWp; out vec3 vN; out vec4 vP; out vec3 vL; out vec2 vK;
void main() {
  float i = float(gl_InstanceID), s = floor(i / ${PER}.), j = i - s * ${PER}.;
  vec4 hs = vec4(h21(vec2(s, 1.7)), h21(vec2(s, 8.3)), h21(vec2(s, 4.4)), h21(vec2(s, 6.6)));
  const float B = 380.; float t = uTime, ang = hs.x * 6.283, spd = 2. + 2.5 * hs.y;
  vec2 dir = vec2(cos(ang), sin(ang)), side = vec2(-dir.y, dir.x);
  vec2 c = around(hs.xy + (dir * spd * t + side * 30. * sin(t * .07 + hs.z * 9.)) / B, B);
  vec2 v2 = dir * spd + side * 2.1 * cos(t * .07 + hs.z * 9.);
  float fy = floorY(c), top = lvl(c), big = step(.75, hs.z), Lf = big > .5 ? 1.3 + 1. * hs.y : .5 + .35 * hs.x, R = (big > .5 ? 7. : 5.) + 9. * hs.y;
  float lo = fy + R + 3., hi = top - R - 3., cy = aroundY(h21(vec2(s, 2.2)), 150.);
  float vis = ss(1., .8, length(c - uCamL.xz) / (B * .5)) * ss(-25., -70., pondSD(c)) * step(lo, hi) * ss(1., .8, abs(cy - uCamL.y) / 75.);
  cy = clamp(cy, lo, hi);
  if (vis < .03) HIDE
  vec4 hj = vec4(h21(vec2(j, s)), h21(vec2(s, j) + 3.1), h21(vec2(j + 7., s)), h21(vec2(s + 2., j)));
  vec3 o, fw;
  if (hs.w < .4) {                       // a ball of fish that turns round on itself
    float th = hj.x * 6.283 + t * (.35 + .25 * hs.y) / (.5 + hj.y) * (hj.z < .5 ? 1. : -1.) * .6, rr = R * (.35 + .65 * hj.y);
    o = vec3(cos(th) * rr, (hj.z - .5) * R * .7 + sin(t * .4 + hj.w * 6.) * .8, sin(th) * rr); fw = normalize(vec3(-sin(th), .05 * cos(t + hj.w * 9.), cos(th)) * (hj.z < .5 ? 1. : -1.) + vec3(v2.x, 0., v2.y) * .08);
  } else {                               // a shoal that travels together, each fish a little ahead or behind
    o = (hj.xyz - .5) * vec3(2.2, .7, 2.2) * R + vec3(sin(t * .5 + hj.w * 9.), sin(t * .37 + hj.x * 7.) * .5, cos(t * .43 + hj.y * 8.)) * 1.2;
    fw = normalize(vec3(v2.x, .03 * sin(t * .8 + hj.w * 6.), v2.y) + .15 * vec3(sin(t * .9 + hj.x * 6.), 0., cos(t * .7 + hj.y * 6.)));
  }
  vec3 F = vec3(c.x, cy, c.y) + o, rel = F - uCamL; float dd = length(rel), flee = ss(18., 4., dd);
  F += rel / max(dd, .01) * flee * 9.; fw = normalize(fw + rel / max(dd, .01) * flee * 1.6);
  vec3 rt = normalize(cross(vec3(0., 1., 0.), fw)), up = cross(fw, rt), p = position;
  float back = .5 - p.z, ph = back * 6. - t * (4. + 3. / Lf) * (1. + flee) + hj.w * 40.;
  p.x += sin(ph) * (.02 + .09 * back * back);
  vec3 L = F + (rt * p.x + up * p.y + fw * p.z) * Lf * vis;
  vec3 nn = aP > .5 ? vec3(1., 0., 0.) : normalize(vec3(position.x * 6., (position.y - .01) * 3.5, .2));
  vWp = put(L); vN = dirL(rt * nn.x + up * nn.y + fw * nn.z); vP = vec4(L, over(L)); vL = position; vK = vec2(hs.z, aP + 2. * step(.55, hs.y));
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
  const FISH_FRAG = /* glsl */`${LK}${OUT}${LIGHT}
in vec3 vWp; in vec3 vN; in vec4 vP; in vec3 vL; in vec2 vK;
void main() {
  float d = length(vWp), h = fract(vK.x * 7.3); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), p = vL;
  if (dot(n, rd) > 0.) n = -n;
  vec3 back = h < .3 ? vec3(.20, .42, .72) : h < .55 ? vec3(.22, .58, .48) : h < .8 ? vec3(.92, .62, .22) : vec3(.62, .40, .88);
  vec3 alb = mix(back, vec3(.86, .90, .96), ss(.04, -.05, p.y) * .85 + .1);
  float stripe = step(1.5, vK.y) * ss(.016, .006, abs(p.y - .015 - .03 * p.z)) * step(-.3, p.z), fin_ = mod(vK.y, 2.);
  if (fin_ > .5) alb = back * 1.1;
  float up = dot(n, uY); vec3 sun = sunIn(vP.xyz, vP.w, max(d, 40.), up), fill = fillIn(up, vP.w);
  vec3 c = alb * (sun * (.5 + .7 * sat(dot(n, uSun))) + fill) + sun * .9 * pow(max(dot(reflect(rd, n), uSun), 0.), 10.) * (1. - fin_) + vec3(.35, .95, 1.) * stripe * 1.4;
  c *= 1. - .7 * ss(.012, .006, length(vec2(p.y - .03, p.z - .36))) * step(.04, abs(p.x));   // its eye
  fragColor = fin(lakeMedium(c, vWp, vP.w, uY));
}`;

  // ---- jellyfish: lit from inside, drifting up from the floor to the light, again and again
  const JELLY_VERT = /* glsl */`${VS}
in vec2 aP; in vec4 aSeed;
out vec3 vWp; out vec3 vN; out vec4 vP; out vec4 vK;
void main() {
  const float B = 260.;
  vec2 q = around(aSeed.xy, B); float fy = floorY(q), top = lvl(q), y0 = aroundY(aSeed.z + uTime * (.002 + .002 * aSeed.w), 140.), ph = aSeed.w * 40.;
  float vis = ss(1., .8, length(q - uCamL.xz) / (B * .5)) * ss(-30., -80., pondSD(q)) * ss(fy + 3., fy + 12., y0) * ss(top - 2., top - 10., y0) * ss(1., .8, abs(y0 - uCamL.y) / 70.);
  if (vis < .03) HIDE
  float sz = (1. + 3.2 * aSeed.w * aSeed.w) * vis, pl = pow(.5 + .5 * sin(uTime * 1.4 + ph), 4.);
  vec3 p = position, n = p;
  if (aP.x < .5) { p.xz *= 1. - .16 * pl * aP.y; p.y += .05 * pl; }
  else { float u = aP.y; p.y -= u * (2.2 + 1.5 * aSeed.y); p.xz *= 1. - .3 * u; p.x += sin(uTime * .9 + u * 4. + ph) * u * .25; p.z += cos(uTime * .7 + u * 3.5 + ph * 1.3) * u * .25; n = vec3(p.x, 0., p.z); }
  float sp = uTime * .1 + ph; p.xz = mat2(cos(sp), sin(sp), -sin(sp), cos(sp)) * p.xz;
  vec3 L = vec3(q.x, y0 + 2.5 * sin(uTime * .3 + ph), q.y) + p * sz;
  vWp = put(L); vN = dirL(normalize(n + 1e-4)); vP = vec4(L, over(L)); vK = vec4(aP, fract(aSeed.x * 13.7), vis);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
  const JELLY_FRAG = /* glsl */`${LK}${OUT}${LIGHT}${PAL}
in vec3 vWp; in vec3 vN; in vec4 vP; in vec4 vK;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), P = pal(vK.z);
  float rim = pow(1. - abs(dot(n, rd)), 2.), a = vK.x < .5 ? .16 + .8 * rim + .4 * ss(.7, 1., vK.y) : .5 * (1. - vK.y);
  vec3 c = mix(P, vec3(1.), .15) * a * (.85 + .35 * sin(uTime * 1.4 + vK.z * 40.));
  vec3 T = lakeMedium(vec3(1.), vWp, vP.w, uY) - lakeMedium(vec3(0.), vWp, vP.w, uY);
  fragColor = vec4(c * T * ss(.5, 3., d), 1.);
}`;

  // ---- shafts of light from the surface, along the sun's bent way (seen only from in the water)
  const SHAFT_VERT = /* glsl */`${VS}
in vec4 aSeed;
out vec3 vWp; out vec2 vUv; out float vA; out float vH;
void main() {
  const float B = 170.;
  vec2 q = around(aSeed.xy, B); float r = length(q - uCamL.xz) / (B * .5), vis = ss(1., .75, r) * ss(-20., -60., pondSD(q));
  if (vis < .03) HIDE
  vec3 ax = -sunL(), L0 = vec3(q.x, lvl(q) - .5, q.y);
  float len = (35. + 75. * aSeed.z) * min(1., (L0.y - floorY(q)) / 60.), w = 1.5 + 5. * aSeed.w;
  vec3 L = L0 + ax * position.y * len, e = normalize(L - uCamL), sd = normalize(cross(ax, e));
  L += sd * position.x * w * (1. + .7 * position.y);
  vWp = put(L); vUv = position.xy; vH = over(L);
  vA = vis * (.55 + .45 * sin(uTime * (.3 + .3 * aSeed.x) + aSeed.y * 20.)) * ss(2., 14., length(L - uCamL));
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
  const SHAFT_FRAG = /* glsl */`${LK}${OUT}${LIGHT}
in vec3 vWp; in vec2 vUv; in float vA; in float vH;
void main() {
  float a = vA * (1. - vUv.x * vUv.x) * ss(0., .06, vUv.y) * pow(1. - vUv.y, 1.6);
  vec3 T = lakeMedium(vec3(1.), vWp, vH, uY) - lakeMedium(vec3(0.), vWp, vH, uY);
  fragColor = vec4(vec3(.62, .86, 1.) * SUNC * (.11 * a) * T, 1.);
}`;

  const group = new THREE.Group(); group.name = 'lake life';
  const T = tube(), add = (name, g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.name = name; group.add(o); return o; };
  const glowy = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  const garden = add('lake gardens', inst(T, Math.round(1500 * k), 211), mat(GARDEN_VERT, GARDEN_FRAG, { side: THREE.DoubleSide }));
  const fishG = inst(fish(), NS * PER, 307), school = add('lake fish', fishG, mat(FISH_VERT, FISH_FRAG, { side: THREE.DoubleSide }));
  const jellies = add('lake jellies', inst(jelly(), Math.round(60 * k), 401), mat(JELLY_VERT, JELLY_FRAG, glowy));
  const shafts = add('lake light', inst({ P: [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], I: [0, 1, 2, 1, 3, 2] }, Math.round(36 * k), 503), mat(SHAFT_VERT, SHAFT_FRAG, glowy));
  jellies.renderOrder = shafts.renderOrder = 2;
  // w: the camera's height over the water (m; under 0 in it)
  function show(on, w) { group.visible = on; shafts.visible = on && w < 0; }
  return { group, show, garden, school, jellies, shafts };
}
