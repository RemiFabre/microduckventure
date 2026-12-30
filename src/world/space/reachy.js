import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, DEPTH_GLSL, KM } from './common.js';
import { BODY_VERT } from './bodies.js';

const FRAG = (STEPS) => /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${DEPTH_GLSL}${OUT}
in vec3 vRay;
uniform vec3 uRo;        // the camera, in the model's axes (km)
uniform vec3 uAx, uAy, uAz;   // the model's axes, in the game's
uniform vec4 uPose;      // the head's pitch (down, radians), how far it is sunk (km), the antennas' angle (0 up, 3 down behind), awake 0..1
uniform vec3 uSunM, uEarthM;  // towards the sun and the Earth, in the model's axes
uniform float uShineK;   // how much of the Earth's light reaches it
uniform float uThin;     // the least radius a thin part is drawn with (km): a pixel at its distance
uniform vec4 uHaze;      // seen from under the lake's sky: the air between pales it (rgb, how much)
float sdRBox(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float sdCyl(vec3 p, float r, float h, float rb) { vec2 d = vec2(length(p.xy) - r + rb, abs(p.z) - h + rb); return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - rb; }   // along z
float sdDisc(vec3 p, float r, float h, float rb) { vec2 d = vec2(length(p.yz) - r + rb, abs(p.x) - h + rb); return min(max(d.x, d.y), 0.) + length(max(d, 0.)) - rb; }  // along x
float sdCap(vec3 p, vec3 a, vec3 b, float r) { vec3 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.)) - r; }
float sdEll(vec3 p, vec3 r) { float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.) / max(k1, 1e-6); }
// into the head's own axes: it turns about a point in its neck
vec3 toHead(vec3 p) {
  vec3 d = p - vec3(0., 0., 165. - uPose.y); float c = cos(uPose.x), s = sin(uPose.x);
  return vec3(c * d.x - s * d.z, d.y, s * d.x + c * d.z);
}
// x = the distance to the robot, y = what is there: 1 body, 2 foot, 3 the dark inside and the neck, 4 head, 5 rims,
// 6 lenses, 7 antennas, 8 their springs, 9 their tips
vec2 near2(vec2 a, float d, float id) { return d < a.x ? vec2(d, id) : a; }
vec2 map(vec3 p) {
  vec2 o = vec2(1e9, 0.);
  // the body: an egg, cut open at the top along a saddle, hollow above its waist
  float egg = max(sdCyl(p - vec3(0., 0., 138.), 77.5, 122., 27.), sdEll(p - vec3(0., 0., 78.), vec3(84., 84., 150.)));
  float cf = p.x / max(length(p.xy), 1e-3);
  float top = 142. + 43. * pow(max(cf, 0.), 1.5) + 25. * pow(max(-cf, 0.), 1.5);
  float shell = max(max(egg, (p.z - top) * .7), -max(egg + 5., 124. - p.z));
  o = near2(o, shell, 1.);
  o = near2(o, max(egg + 5.5, p.z - 126.), 3.);                                     // its dark inside
  o = near2(o, sdCyl(p - vec3(0., 0., 11.), 61., 11., 3.), 2.);                      // the foot
  if (p.z > 50.) {
    o = near2(o, sdCyl(p - vec3(0., 0., 148. - .5 * uPose.y), 30., 26., 6.), 3.);    // the neck
    vec3 h = toHead(p);
    o = near2(o, sdRBox(h - vec3(-5., 0., 37.), vec3(46.5, 75., 46.5), 30.), 4.);
    // the face: two lenses in their rims, the bridge and its camera
    vec3 e1 = h - vec3(42., -32.5, 37.), e2 = h - vec3(42., 32.5, 37.);
    o = near2(o, min(sdDisc(e1, 22., 3.4, 1.5), sdDisc(e2, 17., 3.4, 1.5)), 5.);
    o = near2(o, min(sdDisc(e1 - vec3(.8, 0., 0.), 19.2, 3.6, 3.), sdDisc(e2 - vec3(.8, 0., 0.), 14.3, 3.6, 3.)), 6.);
    o = near2(o, min(sdRBox(h - vec3(42., 1.5, 37.), vec3(2.6, 13., 2.6), 1.2), sdDisc(h - vec3(43., 0., 37.), 5.2, 3.6, 1.5)), 5.);
    // the antennas turn about the head's side to side axis, at the back corners of its top
    float ca = cos(uPose.z), sa = sin(uPose.z);
    vec3 q = vec3(h.x + 36., abs(h.y) - 57., h.z - 61.);
    vec3 a = vec3(ca * q.x + sa * q.z, q.y, -sa * q.x + ca * q.z);                  // along the antenna: +z
    float thin = max(1.7, uThin);
    o = near2(o, sdCap(a, vec3(0.), vec3(0., 0., 165.), thin), 7.);
    o = near2(o, sdCap(a, vec3(0., 0., 34.), vec3(0., 0., 55.), max(4.4 + .9 * sin(a.z * 2.4), uThin)), 8.);
    o = near2(o, sdCap(a, vec3(0., 0., 156.), vec3(0., 0., 165.), max(3., uThin)), 9.);
    o = near2(o, sdDisc(vec3(q.y - 4., q.x, q.z + 6.), 11., 5., 2.), 5.);            // the small motor at its foot
  }
  return o;
}
vec3 normalAt(vec3 p, float e) {
  const vec2 k = vec2(1., -1.);
  return normalize(k.xyy * map(p + k.xyy * e).x + k.yyx * map(p + k.yyx * e).x + k.yxy * map(p + k.yxy * e).x + k.xxx * map(p + k.xxx * e).x);
}
void main() {
  vec3 rdg = normalize(vRay), rd = vec3(dot(rdg, uAx), dot(rdg, uAy), dot(rdg, uAz)), ro = uRo;
  // the box it stands in
  vec3 bc = vec3(-8., 0., 197.), bh = vec3(108., 96., 206.), inv = 1. / rd, t0 = (bc - bh - ro) * inv, t1 = (bc + bh - ro) * inv;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  float ta = max(max(tn.x, max(tn.y, tn.z)), 0.), tb = min(tf.x, min(tf.y, tf.z));
  if (tb <= ta) discard;
  if (ta <= 0. && map(ro).x < 0.) discard;   // (a camera inside it: nothing of it is drawn, rather than a dark screen)
  float pix = 2. / (projectionMatrix[1][1] * uRes.y), t = ta, id = 0., best = 1e9, tBest = ta; bool hit = false;
  for (int i = 0; i < ${STEPS}; i++) {
    vec2 m = map(ro + rd * t); float w = pix * t * .6 + .02;
    if (m.x < w) { hit = true; id = m.y; break; }
    float k = m.x / (pix * t + 1e-4); if (k < best) { best = k; tBest = t; id = m.y; }
    t += m.x * .92; if (t > tb) break;
  }
  // a ray that only grazes it: the edge, part of a pixel
  float al = hit ? 1. : sat(1.3 - best);
  if (al <= .01) discard;
  if (!hit) t = tBest;
  vec3 p = ro + rd * t, n = normalAt(p, max(.04, pix * t * .7));
  int k = int(id + .5);
  vec3 alb = vec3(.60, .61, .63); float gloss = .16, shin = 30.; vec3 em = vec3(0.);
  if (k == 2) { alb = vec3(.085, .09, .1); gloss = .1; }
  else if (k == 3) { alb = vec3(.05, .052, .058); gloss = .0; }
  else if (k == 5) { alb = vec3(.022, .023, .026); gloss = .5; shin = 60.; }
  else if (k == 6) { alb = vec3(.010, .012, .018); gloss = 2.2; shin = 240.; }
  else if (k == 7) { alb = vec3(.02, .02, .022); gloss = .3; }
  else if (k == 8) { alb = vec3(.10, .10, .11); gloss = .8; shin = 50.; }
  else if (k == 9) { alb = vec3(.02, .02, .022); gloss = .4; em = vec3(1., .82, .5) * (uPose.w * (1.6 + .5 * sin(uTime * 1.3))); }
  if (k == 1 || k == 4) {
    // close to, its plastic shows the fine lines of its making, at three sizes, and a grain: its skin is never one
    // flat grey, its size can be read and the duck is seen to move along it (each fades out before a pixel holds it)
    vec3 q = k == 4 ? toHead(p) : p; float px = pix * t, w = 0.;
    w += .10 * sat(1. - px / 1.6) * ss(.80, 1., abs(fract(q.z / 8.) - .5) * 2.);
    w += .08 * sat(1. - px / .20) * ss(.78, 1., abs(fract(q.z) - .5) * 2.);
    w += .06 * sat(1. - px / .025) * ss(.74, 1., abs(fract(q.z * 8.) - .5) * 2.);
    vec3 gi = floor(q * 2.5);
    w += .07 * sat(1. - px / .12) * (h21(gi.xy + gi.z * 17.3) - .5);
    alb *= 1. - w;
  }
  // its own shadow: a few steps towards the sun
  float sh = 1., ts = 3.;
  for (int i = 0; i < 10; i++) { float d = map(p + n * .6 + uSunM * ts).x; sh = min(sh, 9. * d / ts); ts += clamp(d, 3., 26.); if (sh < .02 || ts > 240.) break; }
  sh = sat(sh);
  float ao = sat(.25 + .75 * map(p + n * 14.).x / 14.);
  float ndl = max(dot(n, uSunM), 0.), dn = max(.5 + .5 * dot(n, uEarthM), 0.);
  vec3 c = alb * (SUNC * 2.4 * ndl * sh + (SHINE * (1.5 * uShineK * uShineK * dn * sqrt(dn)) + vec3(.05, .055, .07) * (.6 + .4 * n.z)) * ao);
  vec3 hv = normalize(uSunM - rd);
  c += SUNC * 2.4 * sh * gloss * pow(max(dot(n, hv), 0.), shin) * ndl;
  float fr = pow(sat(1. + dot(n, rd)), 3.);
  c += (k == 6 ? vec3(.05, .09, .18) * (.12 + 1.6 * fr) + vec3(1., .86, .6) * (.05 * uPose.w) : SHINE * (.10 * fr * uShineK));   // a lens holds a little of the sky; awake, a warm light
  c += em;
  c = mix(c, uHaze.rgb, uHaze.w);
  gl_FragDepth = hit ? depthAt(rdg * squeeze(t * 1000.)) : .9999999;
  fragColor = vec4(min(throughAir(c, rdg), vec3(40.)), 1.) * al;
}`;

// L.reachy: { c (under its foot), f (the way it faces), up }; tier: the game's quality tier (fewer steps on a phone)
export function createReachy(U, L, tier) {
  const R = L.reachy, X = R.f.clone().normalize(), Z = R.up.clone().normalize(), Y = new THREE.Vector3().crossVectors(Z, X).normalize();
  const mid = R.c.clone().addScaledVector(Z, 197 * KM), RE = 600 * KM;
  const box = new THREE.BoxGeometry(2, 2, 2); box.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  const u = { ...U, uBody: { value: new THREE.Vector4(0, 0, 0, 110 * KM) }, uAxes: { value: new THREE.Matrix3() },
    uRo: { value: new THREE.Vector3() }, uAx: { value: new THREE.Vector3() }, uAy: { value: new THREE.Vector3() }, uAz: { value: new THREE.Vector3() },
    uPose: { value: new THREE.Vector4(0.5, 16, 3.0, 0) }, uSunM: { value: new THREE.Vector3(0, 0, 1) }, uEarthM: { value: new THREE.Vector3(0, 0, -1) },
    uShineK: { value: RE / (RE + Math.max(R.c.y, 0)) }, uThin: { value: 0 }, uHaze: { value: new THREE.Vector4(0.74, 0.85, 1.0, 0) } };
  const mesh = new THREE.Mesh(box, worldMaterial({ vert: BODY_VERT, frag: FRAG(tier > 1 ? 44 : 72), side: THREE.BackSide, depthTest: true, depthWrite: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, uniforms: u }));
  mesh.frustumCulled = false; mesh.name = 'reachy';
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let awake = 0, rev = -1;
  const ease = (x) => x * x * (3 - 2 * x);
  // open: the lake is open (it wakes then, seen from home); sunG: towards the sun, in the game's axes
  function update(F, camU, dt, time, open, sunG, fovK, haze = 0) {
    u.uHaze.value.w = haze;
    const d = camU.distanceTo(mid); v.copy(camU).sub(R.c);
    u.uRo.value.set(v.dot(X) / KM, v.dot(Y) / KM, v.dot(Z) / KM);
    awake = Math.max(0, Math.min(1, awake + (open ? dt / 7 : -dt / 4)));
    const w = ease(awake), wig = w * 0.16 * Math.sin(time * 0.7) * (0.6 + 0.4 * Math.sin(time * 0.23));
    // asleep: the head down in its collar, the antennas hanging behind; awake: it looks down at its lake
    u.uPose.value.set(0.52 - 0.22 * ease(Math.min(1, awake * 1.6)) + 0.03 * w * Math.sin(time * 0.31), 17 - 27 * ease(Math.min(1, awake * 1.4)), 3.0 * (1 - ease(Math.max(0, awake * 1.5 - 0.5))) + wig, w);
    u.uThin.value = 0.55 * fovK * d / KM;
    v.copy(mid).sub(camU); F.dirToGame(v); u.uBody.value.set(v.x, v.y, v.z, 110 * KM);
    if (rev !== F.rev) {
      rev = F.rev;
      F.dirToGame(a.copy(X)); F.dirToGame(b.copy(Y)); F.dirToGame(c.copy(Z));
      u.uAx.value.copy(a); u.uAy.value.copy(b); u.uAz.value.copy(c);
      u.uAxes.value.set(a.x * 122e3, b.x * 98e3, c.x * 208e3, a.y * 122e3, b.y * 98e3, c.y * 208e3, a.z * 122e3, b.z * 98e3, c.z * 208e3);
    }
    u.uSunM.value.set(sunG.dot(u.uAx.value), sunG.dot(u.uAy.value), sunG.dot(u.uAz.value));
    F.dirToGame(v.set(0, -1, 0)); u.uEarthM.value.set(v.dot(u.uAx.value), v.dot(u.uAy.value), v.dot(u.uAz.value));
    return awake;
  }
  return { mesh, update, mid, uBody: u.uBody, pose: u.uPose.value, get awake() { return awake; } };
}
// What the duck bounces off (the universe; metres): balls that fill its body, its foot and its head, each standing at
// most 12 km out of the skin, and between them leaving no point of the skin out (a set-cover search run once, its
// result below: x forward, y to its side, z up, radius; km; the head's in the head's own axes). The game sweeps the
// duck's path against each ball, so the giant is never flown into, and the camera, a few metres behind the duck,
// never ends up inside it. Known from the start: it is solid whether or not it is drawn. pose(): the head's balls
// follow the head (it lifts and looks up when the giant wakes).
const BODY_BALLS = [[0, 0, 136, 89.5], [0, 0, 94, 89.5], [-30, -18, 58, 54], [-18, 30, 58, 54], [18, -30, 58, 54], [30, 18, 58, 54], [-48, 12, 10, 27], [-12, -48, 10, 27], [12, 48, 10, 27], [48, -12, 10, 27], [-42, -24, 10, 27], [-24, 42, 10, 27], [24, -42, 10, 27], [42, 24, 10, 27], [-6, -6, 154, 81], [-6, 0, 10, 27], [-48, 12, 46, 40], [-12, -48, 46, 40], [12, 48, 46, 40], [48, -12, 46, 40], [18, -6, 10, 27], [6, 18, 10, 27], [-6, -18, 10, 27], [-36, 24, 10, 27], [-42, -6, 10, 27], [-36, -42, 10, 22.7], [24, 42, 10, 27], [36, -42, 10, 22.7], [-12, 42, 10, 27], [6, -54, 16, 22.6], [54, 6, 16, 22.6], [-30, 30, 10, 27], [-24, 42, 46, 41.1], [-42, -24, 46, 41.1], [24, -30, 58, 51.1], [18, 24, 64, 59.5]];
const HEAD_BALLS = [[-2, -32, 34, 55], [-2, 28, 40, 55.5], [-8, 28, 34, 55.5], [-8, -32, 40, 55], [-2, -2, 40, 55.5], [4, 34, 28, 49.5], [-14, 34, 46, 49.5], [-14, -32, 28, 49.5], [4, -38, 46, 49], [10, 40, 46, 43.5], [-2, -2, 34, 55.5], [-14, 40, 28, 47], [10, -38, 22, 43.5], [-38, -2, 58, 24.9], [-14, 4, 34, 49.5], [-14, -32, 46, 49.5], [10, 40, 22, 43.5], [10, -2, 52, 43.5], [10, -2, 22, 43.5]];
export function reachyBalls(R) {
  const X = R.f.clone().normalize(), Z = R.up.clone().normalize(), Y = new THREE.Vector3().crossVectors(Z, X).normalize();
  const put = (c, x, y, z) => c.copy(R.c).addScaledVector(X, x * KM).addScaledVector(Y, y * KM).addScaledVector(Z, z * KM);
  const balls = [...BODY_BALLS, ...HEAD_BALLS].map((b) => ({ c: put(new THREE.Vector3(), b[0], b[1], b[2]), r: b[3] * KM }));
  // pitch: the head's turn down (radians); sunk: how far it is sunk in its collar (km): reachy's uPose.xy
  balls.pose = (pitch, sunk) => {
    const c = Math.cos(pitch), s = Math.sin(pitch);
    for (let i = 0; i < HEAD_BALLS.length; i++) { const b = HEAD_BALLS[i]; put(balls[BODY_BALLS.length + i].c, c * b[0] + s * b[2], b[1], 165 - sunk - s * b[0] + c * b[2]); }
  };
  balls.pose(0.52, 17);   // asleep
  return balls;
}
