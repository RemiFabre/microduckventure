import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, WORLD, HALFW, deltaW, PIT } from '../world/terrain.js';
import { FLOAT } from './player.js';
import { sin, cos, min, max, abs, pow, floor, hypot, ihash, clamp, sstep, atan2, TAU, PI } from '../core/math.js';

const CELL = WORLD / 128, SIDE = 4, PERIOD = CELL * SIDE, NS = SIDE * SIDE, NP = WORLD / PERIOD; // 16 slots that wrap around the boat: always there within 1 km
// the ramp: length, width, height of the lip, how it curves up (1 = a flat plank)
const L = 14, W = 8, LIP = 3, EXP = 1.65, KEEL = 0.36, LIPV = LIP * EXP / L; // KEEL: the hull rides this much over the planks
const STEP = 0.8, MAXV = 27, G24 = 24;
// the waves: height of a big one, metres from crest to foot ahead and behind, half length of a crest, their pace (m/s)
const SH = 5.5, FRONT = 26, BACK = 38, HALF = 330, PACE = 12;
// the way they all travel (a heading, as P.yaw): towards somebody who sails from the boat's mooring to the wings and the
// island, a little from the side. (The old swells came almost end on to that course: from the boat a line, not a wave.)
const WAY = 1.53, DX = sin(WAY), DZ = -cos(WAY);
// the sets: metres from one to the next across and along the crests, waves in a set, metres between them, and how high
// the front one, the big one and the last one are
const LA = 340, LL = 800, NA = 5, NL = 3, NW = 3, GAP = 60, TALL = [0.5, 1, 0.72], NN = 11, SEG = 2 * HALF / (NN - 1);
const FAR = 760, NEAR = 560;               // seen in full up to NEAR metres, gone at FAR
const SWEET = 9;
const BREAK = 240, KB = TAU / BREAK, BOW = 22;

const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;
const V_RAMP = /* glsl */`
${GLSL_COMMON}
in vec4 aC;   // colour, stuff (0 wood, 1 paint, 2 flag, 3 foam, 4 the deck)
in vec4 iR;   // x, lift, z, shown 0..1
in vec2 iD;   // the way up the ramp (x, z)
out vec3 vWp; out vec3 vN; out vec3 vL; out vec4 vC;
void main() {
  vec3 p = position, n = normal;               // x across, y up, z along the way up
  if (aC.w > 1.5 && aC.w < 2.5) {              // the pennants stream and flap
    float a = abs(p.x) - ${(W / 2).toFixed(2)}, f = sin(uTime * 7. - a * 3.2 + iR.x) * .16 * a;
    p.x -= sign(p.x) * a * .3; p.z += f + a * .75; n = normalize(vec3(-.5 * cos(uTime * 7. - a * 3.2 + iR.x) - sign(p.x) * .9, 0., 1.)); // slanting, so that no side sees both edge on
  }
  p *= iR.w; if (aC.w < 2.5 || aC.w > 3.5) p.y += iR.y;
  vec3 d = vec3(iD.x, 0., iD.y), r = vec3(-iD.y, 0., iD.x), w = vec3(iR.x, 0., iR.z) + r * p.x + d * p.z; w.y = p.y;
  vWp = w; vN = r * n.x + d * n.z + vec3(0., n.y, 0.); vL = position; vC = aC;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
}`;
const F_RAMP = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vL; in vec4 vC;
void main() {
  vec3 n = normalize(vN), V = normalize(uCam - vWp), alb = vC.rgb; int k = int(vC.w + .5); float thru = 0.;
  if (k == 3) { // foam where the ramp sits in the water: broken, breathing, over the sea sheet
    float e = max(abs(vL.x) - ${(W / 2).toFixed(2)}, abs(vL.z) - ${(L / 2).toFixed(2)});
    float m = texture(uDetailTex, vWp.xz * .21 + uTime * .02).b * .6 + texture(uDetailTex, vWp.zx * .53).b * .4;
    if (m < .34 + .3 * e + .05 * sin(uTime * 1.6 + vL.z)) discard;
    fragColor = fin(applyMedium(vec3(.86, .95, 1.) * 1.8, vWp)); return;
  }
  if (dot(n, V) < 0.) n = -n;
  float g = texture(uDetailTex, vec2(vL.z * .9 + vL.y * .7, vL.x * .11)).b;
  if (k == 4) { // planks laid across, painted with arrows that say which way is up, a chequered lip
    float pl = fract(vL.z / .5), seam = ss(.0, .07, pl) * ss(1., .93, pl);
    alb *= (.7 + .3 * hs(floor(vL.z / .5))) * (.6 + .75 * g);
    float a = fract((vL.z + abs(vL.x) * .75) / 3.4 + .1), ar = step(a, .42) * step(abs(vL.x), 2.7) * step(-6., vL.z) * step(vL.z, 5.3);
    alb = mix(alb, vec3(.92, .86, .72) * (.75 + .4 * g), ar);
    if (abs(vL.x) > 3.45) alb = vec3(.85, .10, .04);
    if (vL.z > 5.9) alb = mod(floor(vL.x) + floor((vL.z - 5.9) / .55), 2.) < .5 ? vec3(.90, .86, .76) : vec3(.85, .10, .04);
    alb *= mix(.35, 1., seam);
  } else if (k == 0) alb *= .6 + .7 * g;
  else if (k == 2) thru = .7;
  else alb *= .85 + .25 * g;
  float nl = dot(n, uSun);
  vec3 c = alb * (sunE(vWp.y) * (sat(nl) + thru * sat(-nl * .8 + .3)) + amb(vWp, n, .8));
  c *= mix(.55, 1., ss(-.1, .5, vWp.y));    // wet at the waterline
  fragColor = fin(applyMedium(c, vWp));
}`;

// the crest is not a ruler's line: it snakes a little (the same sum in wiggle(), below)
const V_SWELL = /* glsl */`
${GLSL_COMMON}
in vec4 iW;   // x, z of the middle of its crest; from where to where along the crest this piece goes
in vec4 iH;   // how much of the wave the sea floor allows at both ends of the piece (0..1), the wave's height, its own number
uniform float uLow;  // 1 when somebody who is not in the boat is close to the water: the waves lie down around them
out vec3 vWp; out vec3 vN; out vec4 vL; out float vF;
void main() {
  float l = mix(iW.z, iW.w, position.x), u = position.z, w = u > 0. ? ${FRONT.toFixed(1)} : ${BACK.toFixed(1)}, a = u * w, q = l * .013 + iH.w, q2 = l * .031 + iH.w * 1.7;
  float lh = l / ${HALF.toFixed(1)}, off = 4. * sin(q) + 2. * sin(q2) - ${BOW.toFixed(1)} * lh * lh, dof = .052 * cos(q) + .062 * cos(q2) - ${(2 * BOW / HALF).toFixed(6)} * lh;
  vec2 d = vec2(${DX.toFixed(6)}, ${DZ.toFixed(6)}), r = vec2(-d.y, d.x), xz = iW.xy + d * (a + off) + r * l;
  float H = iH.z * mix(iH.x, iH.y, position.x * position.x * (3. - 2. * position.x)) * (1. - ss(.5, 1., abs(lh)));
  vF = ss(1., .35, abs(lh)) * ss(.15, .55, .5 + .5 * cos(l * ${KB.toFixed(6)} + (iH.w / 6.2831853 - .5) * 1.4)); // where the crest breaks white
  // seen from afar a wave is drawn taller than it is (up to 1.9 times at 330 m, its true height from 110 m in), so that it
  // shows from the boat, whose eye is only 2 m up: 5 m at 300 m is 12 pixels. Nothing rides it out there
  H *= 1. + .9 * ss(110., 330., distance(xz, uCam.xz)) * ss(120., 30., uCam.y);
  H *= ss(${FAR.toFixed(1)}, ${NEAR.toFixed(1)}, distance(xz, uCam.xz)) * mix(1., ss(25., 110., distance(xz, uDuck.xz)), uLow);
  float c = cos(1.5707963 * u), h = H * c * c, da = -H * c * sin(1.5707963 * u) * 3.14159265 / w;
  vec2 g = (d - r * dof) * da;
  vWp = vec3(xz.x, h + .01, xz.y); vN = vec3(-g.x, 1., -g.y); vL = vec4(l + iH.w * 97., a, c * c, H);
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(vWp), 1.);
}`;
const F_SWELL = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec4 vL; in float vF;
void main() {
  vec3 v = vWp - uCam; float d = length(v), t = vL.z, big = ss(.4, 2.6, vL.w); vec3 V = v / d;
  if (vWp.y < .03) discard;
  vec2 s = (texture(uWaterTex, vWp.xz / 13.).ba + texture(uWaterTex, vWp.zx / 4.7 + .2).ba * .7) * ss(900., 80., d);
  vec3 n = normalize(vN * vec3(1.5, 1., 1.5) + vec3(-s.x * .5, 0., -s.y * .5));
  vec3 R = reflect(V, n); R.y = abs(R.y) + .02; R = normalize(R);
  float F = .025 + .975 * pow(max(1. - max(dot(-V, n), 0.), 0.), 5.), gl = max(dot(R, uSun), 0.);
  // the body: the standing face is darker than the flat sea (it mirrors less sky), with water drawn up it in streaks,
  // and green where the light comes through the thin top
  float face = ss(.03, .20, length(vN.xz)), front = ss(-1., 2., vL.y);
  float st = texture(uDetailTex, vec2(vL.x * .16, vL.y * .013 + uTime * .035)).b * .6 + texture(uDetailTex, vec2(vL.x * .047, vL.y * .02 + uTime * .05)).b * .4;
  vec3 body = mix(seaDeep(V) * .9, vec3(.02, .22, .36) * SKL, face * (.35 + .4 * big) * (.6 + .4 * vF)); // (was a hard dark band beside the crest)
  body = mix(body, vec3(.03, .60, .62) * SKL, ss(.30, .95, t) * (.35 + .5 * big) * (.55 + .9 * st));
  body *= 1. + (st - .5) * .9 * face * front;
  vec3 c = mix(body, skyCol(R) * .85, F * (1. - .7 * face)) + vec3(1., .93, .8) * LK * pow(gl, 300.) * 8.;
  // foam: a bright line along the crest that spills down the front in fingers, with streaks left on the back. Seen from
  // the boat, far away, only the front shows, and its top is very thin: so the further, the lower the foam comes down it
  float m = texture(uDetailTex, vWp.xz * .11).b * .55 + texture(uDetailTex, vWp.zx * .37 + .3).b * .45, near = ss(120., 15., d);
  float fing = texture(uDetailTex, vec2(vL.x * .035, vL.y * .006 + .3 - uTime * .01)).b, wide = 1.4 + min(d * .036, 10.) * mix(1., .4, ss(40., 160., uCam.y)), rear = 1.6 + d * .012;
  float line = ss(-rear - 1.2, -rear * .3, vL.y) * ss(wide + 1. + 8. * fing * fing * big, wide * .4, vL.y);
  float back = ss(-26., -1., vL.y) * ss(.5, -1., vL.y) * .42, k = max(line, back) * big * vF;
  float f = ss(.86 - .86 * k, 1.02 - .74 * k, m + .12) * sat(k * 3.);
  // from near it is not a white sheet: lace, with holes in it that let the water show, and a grain
  float lace = texture(uDetailTex, vWp.xz * .42 + uTime * .012).b * .5 + texture(uDetailTex, vWp.zx * 1.13 - uTime * .01).b * .5;
  f *= mix(1., ss(.18, .52, lace + .30 * line), near);
  c = mix(c, vec3(.88, .96, 1.) * SKL * mix(2., 1.15 + 1.5 * lace, near), f);
  float al = max(ss(.0, .16, t) * ss(.03, .35, vWp.y), f);
  if (al < .02) discard;
  fragColor = vec4(min(applyMedium(c, vWp), vec3(40.)), al);
}`;

export const RAMP = { L, W, LIP, KEEL, LIPV, MAXV, EXP };
const plank = (u) => LIP * pow(clamp(u, 0, 1), EXP);  // height of the planks, u = 0 at the foot, 1 at the lip

function rampGeometry() {
  const p = [], n = [], c = [], ix = []; let nv = 0;
  const v = (x, y, z, N, C, k) => { p.push(x, y, z); n.push(...N); c.push(...C, k); return nv++; };
  const quad = (a, b, d, e, N, C, k) => { const q = [a, b, d, e].map((t) => v(...t, N, C, k)); ix.push(q[0], q[1], q[2], q[0], q[2], q[3]); };
  const WOOD = [0.58, 0.31, 0.11], DARK = [0.26, 0.14, 0.06], RED = [0.85, 0.10, 0.04], CREAM = [0.90, 0.84, 0.70], TEAL = [0.03, 0.36, 0.38], FLAG = [1, 0.30, 0.02];
  const h = W / 2, N = 14, at = (i) => { const u = i / N; return [-L / 2 + L * u, plank(u)]; };
  quad([-h, 0, -L / 2], [h, 0, -L / 2], [h, -0.4, -L / 2 - 1.2], [-h, -0.4, -L / 2 - 1.2], [0, 0.95, -0.3], WOOD, 4); // the foot dips under the water
  for (let i = 0; i < N; i++) {
    const [z0, y0] = at(i), [z1, y1] = at(i + 1), l = hypot(z1 - z0, y1 - y0), up = [0, (z1 - z0) / l, -(y1 - y0) / l];
    quad([-h, y0, z0], [h, y0, z0], [h, y1, z1], [-h, y1, z1], up, WOOD, 4);
    if (i > 3) quad([-h, y0 - 0.22, z0], [h, y0 - 0.22, z0], [h, y1 - 0.22, z1], [-h, y1 - 0.22, z1], up.map((t) => -t), DARK, 0);
    for (const s of [-1, 1]) { // the sides: a cream board under the red edge, wood down to the water
      const m0 = max(y0 - 0.3, -0.5), m1 = max(y1 - 0.3, -0.5), b0 = max(y0 - 0.95, -0.5), b1 = max(y1 - 0.95, -0.5);
      quad([s * h, y0 + 0.06, z0], [s * h, y1 + 0.06, z1], [s * h, m1, z1], [s * h, m0, z0], [s, 0, 0], RED, 1);
      quad([s * h, m0, z0], [s * h, m1, z1], [s * h, b1, z1], [s * h, b0, z0], [s, 0, 0], CREAM, 1);
      quad([s * h, b0, z0], [s * h, b1, z1], [s * h, -0.5, z1], [s * h, -0.5, z0], [s, 0, 0], WOOD, 0);
    }
  }
  // the back, striped red and cream: a wall, not a way in
  for (let i = 0; i < 8; i++) quad([-h + i, LIP + 0.06, L / 2], [-h + i + 1, LIP + 0.06, L / 2], [-h + i + 1, -0.5, L / 2], [-h + i, -0.5, L / 2], [0, 0, 1], i % 2 ? CREAM : RED, 1);
  // round floats along both sides
  const drum = (x, z, r, hl, C) => { const M = 9; for (let i = 0; i < M; i++) { const a = i / M * TAU, b = (i + 1) / M * TAU, m = (a + b) / 2; quad([x + cos(a) * r, sin(a) * r, z - hl], [x + cos(b) * r, sin(b) * r, z - hl], [x + cos(b) * r, sin(b) * r, z + hl], [x + cos(a) * r, sin(a) * r, z + hl], [cos(m), sin(m), 0], C, 1);
    for (const s of [-1, 1]) { const o = v(x, 0, z + s * hl, [0, 0, s], C, 1), q = v(x + cos(a) * r, sin(a) * r, z + s * hl, [0, 0, s], C, 1), t = v(x + cos(b) * r, sin(b) * r, z + s * hl, [0, 0, s], C, 1); ix.push(o, q, t); } } };
  for (const s of [-1, 1]) for (const z of [-2.6, 1.6, 5.4]) drum(s * (h + 0.35), z, 0.5, 1.1, TEAL);
  // two tall poles at the lip, a long pennant on each: what is seen from far away
  for (const s of [-1, 1]) {
    const x = s * (h + 0.1), z = L / 2 - 0.3, r = 0.13, T = LIP + 8.5;
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, b = (i + 1) / 5 * TAU, m = (a + b) / 2; quad([x + cos(a) * r, 0, z + sin(a) * r], [x + cos(b) * r, 0, z + sin(b) * r], [x + cos(b) * r, T, z + sin(b) * r], [x + cos(a) * r, T, z + sin(a) * r], [cos(m), 0, sin(m)], CREAM, 1); }
    for (let i = 0; i < 6; i++) { const a = i / 6, b = (i + 1) / 6, X = (t) => x + s * 5.4 * t, y = T - 1.5, e = (t) => 1.45 * (1 - t); quad([X(a), y + e(a), z], [X(b), y + e(b), z], [X(b), y - e(b), z], [X(a), y - e(a), z], [0, 0, 1], FLAG, 2); }
  }
  { // foam on the water all round
    const y = 0.05, o = 1.5, a = h, b = L / 2, A = h + o, B = L / 2 + o, F = (q) => quad(...q.map(([x, z]) => [x, y, z]), [0, 1, 0], CREAM, 3);
    F([[-A, -B], [A, -B], [A, -b], [-A, -b]]); F([[-A, b], [A, b], [A, B], [-A, B]]); F([[-A, -b], [-a, -b], [-a, b], [-A, b]]); F([[a, -b], [A, -b], [A, b], [a, b]]);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3));
  g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(c), 4)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1)); return g;
}
function swellGeometry(nx, nz) { // one piece of a crest: x along it 0..1, z across it -1 (behind) .. 1 (ahead); faces up only
  const p = [], ix = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) p.push(i / nx, 0, 2 * j / nz - 1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; ix.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); return g;
}
const wiggle = (l, ph) => 4 * sin(l * 0.013 + ph) + 2 * sin(l * 0.031 + ph * 1.7) - BOW * (l / HALF) * (l / HALF); // (the same sum as in the shader)

export function createRamps({ scene, Q, P, clear = [], on = {} }) {
  const group = new THREE.Group(); scene.add(group); group.visible = false;
  const attr = (g, name, n, N = NS) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
  const add = (g, m, order) => { g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; group.add(o); return o; };
  const gR = rampGeometry(), iR = attr(gR, 'iR', 4), iD = attr(gR, 'iD', 2), NPC = NA * NL * NW * (NN - 1), gS = swellGeometry(Q.tier > 1 ? 4 : 6, Q.tier > 1 ? 8 : 12), iW = attr(gS, 'iW', 4, NPC), iH = attr(gS, 'iH', 4, NPC), uLow = { value: 0 };
  const mR = add(gR, worldMaterial({ vert: V_RAMP, frag: F_RAMP, side: THREE.DoubleSide }), 0);
  const mS = add(gS, worldMaterial({ vert: V_SWELL, frag: F_SWELL, uniforms: { uLow }, transparent: true }), 10.5); // over the sea sheet (10), under the boat's foam (11)

  const ramps = [], sets = [], waves = [];
  for (let i = 0; i < NS; i++) {
    const cx = i % SIDE, cz = floor(i / SIDE);
    ramps.push({ i, cx, cz, kx: 1 << 30, kz: 1 << 30, on: false, x: 0, z: 0, dx: 0, dz: -1, y: 0 });
  }
  for (let i = 0; i < NA * NL; i++) {
    const s = { ca: i % NA, cl: floor(i / NA), ka: 1 << 30, kl: 1 << 30, a: 0, l: 0, w: [] }; sets.push(s);
    for (let j = 0; j < NW; j++) { const w = { set: s, j, a: 0, l: 0, h: 0, ph: 0, k: new Float32Array(NN), to: new Float32Array(NN) }; s.w.push(w); waves.push(w); }
  }
  let clock = 0, ox = 0, oz = 0, lx = 0, lz = 0, nextNode = 0, seenAt = -9; // ox, oz: how far the world has been wrapped under the waves
  const moored = { x: 0, z: 0, on: false };                                   // where the player last left the boat
  const open = (x, z, d) => terrain(x, z) < -d;
  const pinned = new Set(), AIM = 35 * PI / 180;
  function face(r, mx, mz, px, pz) {
    const bx = r.x - px, bz = r.z - pz; if (hypot(bx, bz) < 30 || pinned.has(mx * 65536 + mz) || ihash(mx, mz, 97) < 0.2) return;
    const b = atan2(bx, -bz), off = (ihash(mx, mz, 98) * 2 - 1) * AIM;
    for (const a of [b + off, b]) { // (the planks and a long way past the lip must be open water: else straight along the line, else its own)
      const dx = sin(a), dz = -cos(a); let ok = true;
      for (let k = -60; ok && k <= 180; k += 30) ok = open(r.x + dx * k, r.z + dz * k, 3);
      if (ok) { r.dx = dx; r.dz = dz; return; }
    }
  }
  function lay(px, pz, fixed = false) {
    for (let i = 0; i < NS; i++) {
      const r = ramps[i], bx = (r.cx + 0.5) * CELL, bz = (r.cz + 0.5) * CELL, kx = Math.round((px - bx) / PERIOD), kz = Math.round((pz - bz) / PERIOD);
      if (kx === r.kx && kz === r.kz) continue;
      const X = bx + kx * PERIOD, Z = bz + kz * PERIOD;
      const mx = (((kx % NP) + NP) % NP) * SIDE + r.cx, mz = (((kz % NP) + NP) % NP) * SIDE + r.cz; // the cell's own number, the same after a wrap
      r.kx = kx; r.kz = kz; r.on = false;
      for (let t = 0; t < 4 && !r.on; t++) { // open water before it and a long way after it
        const x = X + (ihash(mx, mz, 71 + t) - 0.5) * 0.7 * CELL, z = Z + (ihash(mx, mz, 81 + t) - 0.5) * 0.7 * CELL, a = ihash(mx, mz, 91 + t) * TAU, dx = sin(a), dz = -cos(a);
        let ok = clear.every((q) => hypot(q.x - x, q.z - z) > 60);
        for (let k = -60; ok && k <= 180; k += 30) ok = open(x + dx * k, z + dz * k, 3);
        if (ok) { r.on = true; r.x = x; r.z = z; r.dx = dx; r.dz = dz; r.cell = mx * 65536 + mz; if (!fixed) face(r, mx, mz, px, pz); }
      }
    }
  }

  // each wave as the tests ask for it: where the middle of its crest is now, its height there, the way it goes
  const swells = waves.map((w) => ({ w, a: 0, dx: DX, dz: DZ, get x() { return ox + DX * (w.a + PACE * clock + wiggle(0, w.ph)) - DZ * w.l; }, get z() { return oz + DZ * (w.a + PACE * clock + wiggle(0, w.ph)) + DX * w.l; }, get h() { return w.h * w.k[NN >> 1]; }, get on() { return w.h > 0; }, set on(v) { if (!v) w.h = 0; } }));

  // ---- the waves. Their own frame: a along the way they travel, less what they have travelled; l along the crests
  // How much of a wave the place (x, z) allows: none over a shallow, nor near a thing that must stay in flat water
  const away = (x, z, q, r0, r1) => sstep(r0, r1, hypot(deltaW(q.x - x), deltaW(q.z - z)));
  function room(x, z) {
    let k = sstep(3, 7, -terrain(x, z)); if (k <= 0) return 0;
    for (let i = 0; i < clear.length; i++) if (i || P.mode !== 'boat') k *= away(x, z, clear[i], 45, 95); // (in the boat, its mooring is empty)
    for (let i = 0; i < NS; i++) if (ramps[i].on) k *= away(x, z, ramps[i], 48, 100);
    if (PIT) k *= away(x, z, PIT, 60, 110);
    if (moored.on && P.mode !== 'boat') k *= away(x, z, moored, 45, 95);
    return k;
  }
  // the same at the node n of a wave: there, half a node to each side, and where it will be in 3 seconds
  function look(w, n) {
    const l = w.l - HALF + n * SEG, a = w.a + PACE * clock + wiggle(l - w.l, w.ph), x = ox + DX * a - DZ * l, z = oz + DZ * a + DX * l, h = SEG / 2;
    let k = room(x, z); if (k > 0) k = min(k, room(x + DX * 36, z + DZ * 36)); if (k > 0) k = min(k, room(x + DX * 12 - DZ * h, z + DZ * 12 + DX * h)); if (k > 0) k = min(k, room(x + DX * 12 + DZ * h, z + DZ * 12 - DX * h));
    w.to[n] = k;
  }
  // each set stands in the copy of its cell nearest the player, as the ramps do, but on the grid that travels
  function flow(px, pz) {
    if (abs(px - lx) > HALFW) ox += WORLD * Math.round((px - lx) / WORLD); if (abs(pz - lz) > HALFW) oz += WORLD * Math.round((pz - lz) / WORLD); lx = px; lz = pz; // once round the world: the waves come along
    const X = px - ox, Z = pz - oz, A = X * DX + Z * DZ - PACE * clock, B = -X * DZ + Z * DX;
    for (const s of sets) {
      const ba = (s.ca + 0.5) * LA, bl = (s.cl + 0.5) * LL, ka = Math.round((A - ba) / (NA * LA)), kl = Math.round((B - bl) / (NL * LL));
      if (ka === s.ka && kl === s.kl) continue;
      s.ka = ka; s.kl = kl; const ia = s.ca + ka * NA, il = s.cl + kl * NL;
      s.a = ba + ka * NA * LA + (ihash(ia, il, 101) - 0.5) * 80; s.l = bl + kl * NL * LL + (ihash(ia, il, 102) - 0.5) * 120 + (ia & 1 ? LL / 2 : 0);
      const H = SH * (0.78 + 0.22 * ihash(ia, il, 103)), two = ihash(ia, il, 104) < 0.3;
      for (const w of s.w) { w.a = s.a + (1 - w.j) * GAP; w.l = s.l + (ihash(ia, il, 105 + w.j) - 0.5) * 50; w.h = two && w.j === 2 ? 0 : H * TALL[w.j]; w.ph = ihash(ia, il, 109 + w.j) * TAU; for (let n = 0; n < NN; n++) { look(w, n); w.k[n] = w.to[n]; } }
    }
  }
  function settle(dt) { // a few nodes look at the sea floor each frame; every wave rises or sinks towards what they saw
    const N = waves.length * NN; for (let i = 0; i < 20; i++) { nextNode = (nextNode + 1) % N; look(waves[floor(nextNode / NN)], nextNode % NN); }
    const up = 0.5 * dt, down = 0.6 * dt; for (const w of waves) for (let n = 0; n < NN; n++) { const d = w.to[n] - w.k[n]; w.k[n] += clamp(d, -down, up); }
  }
  // the wave at (x, z), t seconds from now: its height; hit: metres ahead of its crest, and its height at the crest there
  const hit = { a: 0, H: 0 };
  function swellAt(x, z, t = 0) {
    let h = 0; hit.a = 0; hit.H = 0; if (st.calm) return 0;
    const X = x - ox, Z = z - oz, A = X * DX + Z * DZ - PACE * (clock + t), B = -X * DZ + Z * DX;
    for (const s of sets) {
      if (abs(A - s.a) > GAP + BACK + 7 + BOW || abs(B - s.l) > HALF + 26) continue; // (+ BOW: the ends trail behind)
      for (const w of s.w) {
        const l = B - w.l; if (w.h <= 0 || abs(l) >= HALF) continue;
        const a = A - w.a - wiggle(l, w.ph); if (a >= FRONT || a <= -BACK) continue;
        const q = (l + HALF) / SEG, n = min(NN - 2, floor(q)), f = q - n, c = cos(PI / 2 * a / (a > 0 ? FRONT : BACK));
        const H = w.h * (w.k[n] + (w.k[n + 1] - w.k[n]) * f * f * (3 - 2 * f)) * (1 - sstep(0.5, 1, abs(l) / HALF)), y = H * c * c;
        if (y > h) { h = y; hit.a = a; hit.H = H; }
      }
    }
    return h;
  }

  const st = { on: null, vy: 0, free: false, late: 0, pop: 0, push: 0, launches: 0, lastV: 0, hold: 0, surf: 0, lost: 0, told: false, best: 0, calm: false };
  function glide(dt, onWater) {
    const pos = P.pos, vel = P.vel, w = swellAt(pos.x, pos.z, dt), v = hypot(vel.x, vel.z), out = P.fwd.x * DX + P.fwd.z * DZ, along = abs(-P.fwd.x * DZ + P.fwd.z * DX);
    let k = 0;
    if (onWater && !st.free && w > 0 && hit.a > -5 && hit.a < FRONT - 3) k = sstep(0.55, 0.8, along) * sstep(-0.45, -0.2, out) * sstep(0.8, 2, hit.H) * sstep(8, 16, v) * sstep(FRONT - 3, FRONT - 9, hit.a) * sstep(-5, -1, hit.a);
    st.hold = k; P.surf = st.surf;
    if (k > 0) {
      const u = clamp(PACE + 1.8 * (SWEET - hit.a) - (vel.x * DX + vel.z * DZ), -24, 24) * k * dt; pos.x += DX * u; pos.z += DZ * u;
      const s = 0.95 * k * sstep(1, 3.5, hit.H); if (P.surge < s) P.surge = min(s, P.surge + 2.5 * dt);
    }
    if (k > 0.3) { st.surf += dt + st.lost; st.lost = 0; if (!st.told && st.surf > 1.5) { st.told = true; on.surfStart?.(); } }
    else if (st.surf > 0) { st.lost += dt; if (st.lost > 0.4) endSurf(); } // (a short miss is not the end of the ride)
  }
  function endSurf() { const t = st.surf; st.surf = st.lost = P.surf = 0; st.told = false; if (t > st.best) st.best = t; if (t >= 3) on.surf?.(t); }

  // Called by the boat's driving, after pos.x and pos.z have moved by vel * dt. onWater: the boat was riding the
  // surface when the frame began. Returns true when the boat's height is settled here (it rides a swell or a ramp).
  function ride(dt, onWater) {
    const pos = P.pos, vel = P.vel, was = P.water, planks = st.on; P.pop = 0; P.heel = 0;
    if (P.size > 1.5) { P.water = P.swell = 0; st.on = null; return false; }
    lay(pos.x, pos.z); flow(pos.x, pos.z);
    if (vel.y > 0 && vel.y !== st.vy) st.free = true; else if (vel.y <= 0) st.free = false; // it has hopped: nothing here holds it down
    glide(dt, onWater);
    let r = null, s = 0, l = 0, under = false; // the ramp near the boat, and the boat in its frame: s along, l across
    for (const q of ramps) if (q.on && abs(q.x - pos.x) < 24 && abs(q.z - pos.z) < 24) { r = q; break; }
    if (r) {
      const base = pos.y - FLOAT, x0 = pos.x - vel.x * dt, z0 = pos.z - vel.z * dt, n = max(1, Math.ceil(hypot(vel.x, vel.z) * dt / 0.8)), wasOn = st.on === r;
      const S = (x, z) => (x - r.x) * r.dx + (z - r.z) * r.dz, A = (x, z) => -(x - r.x) * r.dz + (z - r.z) * r.dx;
      const s0 = S(x0, z0), l0 = A(x0, z0), s1 = S(pos.x, pos.z), l1 = A(pos.x, pos.z);
      s = s1; l = l1;
      if (wasOn && s1 > L / 2 && s0 <= L / 2 && abs(l1) < W / 2) { // over the lip: it flies at the lip's own angle, whatever the frame rate
        const vs = vel.x * r.dx + vel.z * r.dz, vy = min(MAXV, vs * LIPV), t = min(dt, (s1 - L / 2) / max(vs, 1));
        P.swell = P.water = swellAt(pos.x, pos.z, dt); pos.y = FLOAT + r.y + LIP + KEEL - vy * (dt - t); vel.y = vy; st.vy = 0; st.free = true; st.on = null; st.late = 0;
        st.launches++; st.lastV = vy; P.cam.lag += min(0.5, vy * 0.025); on.ramp?.(vy); return false;
      }
      for (let i = 1; i <= n; i++) { // its walls: from the side and from behind the boat is turned along them, never through
        const k = i / n, sk = s0 + (s1 - s0) * k, lk = l0 + (l1 - l0) * k;
        if (sk <= -L / 2 || sk >= L / 2 + 1.7 || abs(lk) >= W / 2 + 1.5) continue;
        if (base >= r.y + plank(sk / L + 0.5) - STEP) continue; // low enough to climb, or it is over it
        // the edge it has come through (how deep, against each), and the way along that edge
        const side = lk < 0 ? -1 : 1, back = (L / 2 + 1.7 - sk) < (W / 2 + 1.5 - abs(lk));
        const nx = back ? r.dx : -r.dz * side, nz = back ? r.dz : r.dx * side;
        if (back) { s = L / 2 + 1.71; l = lk; } else { l = (W / 2 + 1.51) * side; s = sk; }
        pos.x = r.x + r.dx * s - r.dz * l; pos.z = r.z + r.dz * s + r.dx * l;
        let tx = -nz, tz = nx, along = tx * sin(P.yaw) - tz * cos(P.yaw);
        if (abs(along) < 0.15) along = back ? (-r.dz * tx + r.dx * tz) * side : -(r.dx * tx + r.dz * tz); // square on: round the nearer corner, or down to the foot
        if (along < 0) { tx = -tx; tz = -tz; }
        const vn = vel.x * nx + vel.z * nz, vt = vel.x * tx + vel.z * tz;
        if (vn < 0) { const v = max(vt, 0) - 0.5 * vn * dt * 12; vel.x = tx * min(v, 60); vel.z = tz * min(v, 60); if (vn < -8) P.cam.shake = 1; }
        let d = atan2(tx, -tz) - P.yaw; d = atan2(sin(d), cos(d)); P.yaw += d * min(1, 7 * dt); st.push++;
        under = true; break;
      }
    }
    const w = swellAt(pos.x, pos.z, dt), top = hit.H; let surf = w, slopeV = 0, ramp = null;
    if (r && !under && s > -L / 2 && s <= L / 2 && abs(l) < W / 2) {
      const u = s / L + 0.5, y = r.y + plank(u) + KEEL * sstep(0, 0.12, u);
      if (y >= w) { ramp = r; surf = y; slopeV = (vel.x * r.dx + vel.z * r.dz) * LIPV * pow(u, EXP - 1); }
    }
    // the wave's slope across the boat: rise per metre towards its left
    if (w > 0) { const e = hit.a > 0 ? FRONT : BACK; P.heel = top * PI / (2 * e) * sin(PI * hit.a / e) * (P.fwd.x * DZ - P.fwd.z * DX); }
    P.swell = w; P.water = surf; st.on = ramp && (onWater || pos.y <= FLOAT + surf + 0.3) && !st.free ? ramp : null;
    const hop = P.boostHeld ? 10.5 : 8.5, crest = top > 0.5 ? sstep(0.5, 0.88, w / top) * 1.6 * top : 0, kick = hop + crest;
    if (ramp && st.on) P.pop = min(MAXV, (vel.x * r.dx + vel.z * r.dz) * LIPV) + 1.5;   // a hop on the ramp is the ramp's launch, and a little more
    else if (onWater && crest > 0) P.pop = kick;                                  // a hop on the crest: the wave throws the boat up, the higher the wave the harder
    if (st.free || !onWater || (vel.y < 0 && vel.y !== st.vy)) { st.vy = 0; return false; }   // in the air, or about to land
    if (surf === 0 && was === 0) { if (vel.y === st.vy) vel.y = 0; st.vy = 0; return false; }  // flat water: the boat's own rules
    if (planks && !ramp && was - surf > 0.5) { vel.y = clamp(vel.y, 0.01, 5); st.vy = 0; st.free = true; return false; } // off the side of a ramp: it falls
    const v = ramp ? slopeV : clamp((surf - was) / dt, -30, 34), y1 = FLOAT + surf;
    // (over a crest the boat stays on the water, however fast it goes: only a hop takes it into the air)
    pos.y = pos.y < y1 ? min(y1, pos.y + (max(v, 0) + 9) * dt) : max(y1, pos.y - (max(-v, 0) + 9) * dt);
    vel.y = st.vy = v; return true;
  }

  // the same ramps drawn on another world (the lava rivers, lab/lava.js): list = [{ x, y, z, dx, dz }], y the level they
  // stand on, or null. Only drawn here: update() is not called there, and whoever lends them says how they are ridden
  function lend(list) {
    const k = list ? min(NS, list.length) : 0; group.visible = mR.visible = k > 0; mS.visible = false; gR.instanceCount = k;
    for (let i = 0; i < k; i++) { const r = list[i]; iR.setXYZW(i, r.x, r.y, r.z, 1); iD.setXY(i, r.dx, r.dz); } if (k) iR.needsUpdate = iD.needsUpdate = true;
  }
  const stats = { tris: 0, calls: 2, pieces: 0 };
  // after the player: moves the waves on, and draws what is around the player
  function update(dt, camera, P_, env) {
    const boating = P.mode === 'boat', seen = P.size < 1.5 && !(env && env.under), show = seen && P.pos.y < 700;
    if (!boating) { P.water = P.swell = P.pop = P.heel = 0; st.on = null; st.free = false; if (st.surf > 0) endSurf(); }
    if (boating) { moored.x = P.pos.x; moored.z = P.pos.z; moored.on = true; }
    clock += dt; const ramped = P.can.boat && P.size < 1.5 && P.pos.y < 400; group.visible = show || ramped;
    mS.visible = false; mR.visible = false; if (ramped) lay(P.pos.x, P.pos.z);
    let n = 0;
    if (ramped) for (const r of ramps) {
      if (!r.on) continue;
      const d = hypot(r.x - camera.position.x, r.z - camera.position.z), k = sstep(990, 850, d); if (k <= 0) continue;
      iR.setXYZW(n, r.x, r.y, r.z, k); iD.setXY(n++, r.dx, r.dz);
    }
    gR.instanceCount = n; mR.visible = n > 0; if (n) iR.needsUpdate = iD.needsUpdate = true; stats.tris = n * gR.index.count / 3;
    if (!show || st.calm) return;
    if (!ramped) lay(P.pos.x, P.pos.z); // (the waves lie down around the ramps, shown or not)
    if (clock - seenAt > 1.5) for (const s of sets) s.ka = 1 << 30; // back after a while: look at the sea floor afresh
    seenAt = clock; flow(P.pos.x, P.pos.z); settle(dt);
    uLow.value = boating ? 0 : sstep(45, 20, P.pos.y);
    // the pieces of crest that are high enough, near enough and not behind the camera
    const cp = camera.position, e = camera.matrixWorld.elements, fl = hypot(e[8], e[10]) || 1, fx = -e[8] / fl, fz = -e[10] / fl, down = abs(e[9]) > 0.6; n = 0;
    for (const w of waves) {
      if (w.h <= 0) continue; const a = w.a + PACE * clock, x = ox + DX * a - DZ * w.l, z = oz + DZ * a + DX * w.l;
      for (let i = 0; i < NN - 1; i++) {
        if (w.k[i] + w.k[i + 1] < 0.02) continue;
        const l0 = i * SEG - HALF, m = l0 + SEG / 2, ex = x - DZ * m - cp.x, ez = z + DX * m - cp.z; if (ex * ex + ez * ez > (FAR + 40) * (FAR + 40) || (!down && ex * fx + ez * fz < -60)) continue;
        iW.setXYZW(n, x, z, l0, l0 + SEG); iH.setXYZW(n++, w.k[i], w.k[i + 1], w.h, w.ph);
      }
    }
    gS.instanceCount = n; mS.visible = n > 0; stats.pieces = n; stats.tris += n * gS.index.count / 3; if (n) iW.needsUpdate = iH.needsUpdate = true;
  }
  // the ramp nearest a place (for what the game hangs over one): the slots are laid as if the boat were there; the
  // next frame lays them round the boat again
  // (laid with their cells' own facings, the one found kept so for good; the next frame lays the others round the boat
  // again, facing the player)
  function near(x, z) {
    for (const r of ramps) r.kx = 1 << 30; lay(x, z, true);
    let best = null, bd = 1e30; for (const r of ramps) if (r.on) { const d = hypot(r.x - x, r.z - z); if (d < bd) { bd = d; best = r; } }
    if (best) pinned.add(best.cell); const out = best ? { x: best.x, z: best.z, dx: best.dx, dz: best.dz, d: bd } : null;
    for (const r of ramps) r.kx = 1 << 30;
    return out;
  }
  return { lend, group, update, ride, swellAt, hit, near, ramps, swells, WAVE: { SH, FRONT, BACK, HALF, PACE, DX, DZ, WAY }, frame: () => ({ ox, oz }), st, stats: () => stats, SIZE: { L, W, LIP }, get clock() { return clock; } };
}
