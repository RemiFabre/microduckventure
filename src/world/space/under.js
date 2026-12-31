import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';
import { LAKE_GLSL } from './lakewater.js';
import { DOG } from './dog.js';
import { bake } from './sleepers.js';
import { POND_HALF } from './ponds.js';
import { createLife } from './lakelife.js';
import { createFinds } from './lakefinds.js';

const { sqrt, min, max, abs, hypot, sin, cos, PI, atan2 } = Math;
const sst = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const mix3 = (a, b, t) => { a[0] += (b[0] - a[0]) * t; a[1] += (b[1] - a[1]) * t; a[2] += (b[2] - a[2]) * t; };
const BUILD = 20e3, SHOW = 9e3;      // worked out within this height over the ground (m), shown within that
const V3 = THREE.Vector3;

// ---------------------------------------------------------------- where things lie (lake axes, m; yaw 0: along +Z)
// (since the lake became two ponds they lay under the meadow, 400 to 750 m from the water: now in the big pond, the catfish
// where its long tail begins, 265 m down (its back 80 m under the water), the ball by the dog's head, the bone past its tail)
const CAT = { X: 363, Z: -2621, yaw: 0.30, size: 200 };
const BALL = { X: 1263, Z: 1329, yaw: 0.7, size: 100 };
const BONE = { X: 513, Z: -1771, yaw: 1.0, size: 100 };
// the swimmers: a loop's middle, its half sizes, how it is turned, length (m), speed (m/s, signed), height over the floor, where it starts, its coat 0..1
const LOOPS = [
  [413, -2656, 325, 520, 0.30, 62, 5.0, 27, 0.3, 0.10], [411, -2662, 305, 490, 0.30, 34, -4.2, 17, 2.4, 0.62],
  [1273, 1319, 120, 100, 0.4, 46, 3.6, 24, 1.2, 0.35], [1263, 1329, 92, 104, 0, 31, 3.2, 13, 4.0, 0.85],
  [513, -1771, 165, 145, 0.5, 52, -4.0, 22, 0.4, 0.62], [1150, 800, 140, 540, 0.05, 70, 5.6, 34, 5.2, 0.35],
  [213, -3500, 140, 450, 0, 56, 5.0, 18, 2.0, 0.10],
];

// ---------------------------------------------------------------- shapes: soft blobs melted together (as in sleepers.js)
const turned = (yaw = 0, pitch = 0, roll = 0) => {
  const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch), cr = cos(roll), sr = sin(roll);
  const z = [sy * cp, sp, cy * cp], x0 = [cy, 0, -sy], y0 = [z[1] * x0[2] - z[2] * x0[1], z[2] * x0[0] - z[0] * x0[2], z[0] * x0[1] - z[1] * x0[0]];
  return [...x0.map((v, i) => v * cr + y0[i] * sr), ...y0.map((v, i) => v * cr - x0[i] * sr), ...z];
};
const NOTURN = turned();
function sculpt() {
  const S = [], B = {};
  B.ball = (c, r, k = 0.09, m = NOTURN) => { S.push({ e: true, c, r, k, m, R: max(...r) }); };
  B.limb = (a, b, ra, rb, k = 0.09) => { const d = b.map((v, i) => v - a[i]); S.push({ e: false, k, p: a, d, dd: d[0] ** 2 + d[1] ** 2 + d[2] ** 2, ra, rb, c: a.map((v, i) => v + d[i] / 2), R: hypot(...d) / 2 + max(ra, rb) }); };
  B.D = (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < S.length; i++) {
      const s = S[i], X = x - s.c[0], Y = y - s.c[1], Z = z - s.c[2], reach = d + s.k + s.R; let v;
      if (reach <= 0 || X * X + Y * Y + Z * Z > reach * reach) continue;
      if (s.e) {
        const m = s.m, r = s.r, a = (X * m[0] + Y * m[1] + Z * m[2]) / r[0], b = (X * m[3] + Y * m[4] + Z * m[5]) / r[1], e = (X * m[6] + Y * m[7] + Z * m[8]) / r[2], k0 = sqrt(a * a + b * b + e * e);
        if (k0 < 1e-6) v = -min(r[0], r[1], r[2]); else { const p = a / r[0], q = b / r[1], w = e / r[2]; v = k0 * (k0 - 1) / sqrt(p * p + q * q + w * w); }
      } else {
        const u = s.d, px = x - s.p[0], py = y - s.p[1], pz = z - s.p[2]; let h = (px * u[0] + py * u[1] + pz * u[2]) / s.dd; h = h < 0 ? 0 : h > 1 ? 1 : h;
        const ex = px - u[0] * h, ey = py - u[1] * h, ez = pz - u[2] * h; v = sqrt(ex * ex + ey * ey + ez * ez) - (s.ra + (s.rb - s.ra) * h);
      }
      const h = max(s.k - abs(d - v), 0) / s.k; d = min(d, v) - h * h * s.k * 0.25;
    }
    return d;
  };
  return B;
}

// ---- the great catfish, asleep on its belly: a broad flat head, a wide mouth, its tail curled to its right
function catfish() {
  const b = sculpt();
  b.ball([0, 0.20, 0.98], [0.56, 0.225, 0.46], 0.1);                                   // head
  b.ball([0, 0.29, 0.78], [0.40, 0.21, 0.42], 0.16);                                  // forehead
  b.ball([0, 0.185, 1.27], [0.45, 0.120, 0.22], 0.08);                                // the upper lip, broad and soft
  b.ball([0, 0.24, 0.30], [0.42, 0.25, 0.60], 0.2);                                   // body
  b.ball([0, 0.12, 0.22], [0.49, 0.19, 0.62], 0.15);                                  // its weight, settled on the sand
  b.limb([0, 0.22, 0.0], [0.04, 0.215, -0.50], 0.275, 0.225, 0.2);
  b.limb([0.04, 0.215, -0.50], [0.19, 0.185, -0.92], 0.225, 0.16, 0.12);
  b.limb([0.19, 0.185, -0.92], [0.50, 0.14, -1.24], 0.16, 0.10, 0.1);
  b.ball([0, 0.070, 1.17], [0.46, 0.085, 0.26], 0.02);                                // the lower jaw (a crease under the lip)
  for (const s of [-1, 1]) {
    b.ball([s * 0.345, 0.320, 1.10], [0.105, 0.080, 0.095], 0.06);                      // the lids of its eyes
    b.ball([s * 0.44, 0.12, 1.05], [0.13, 0.12, 0.19], 0.08);                         // cheeks
    b.ball([s * 0.70, 0.050, 0.47], [0.35, 0.056, 0.18], 0.08, turned(s * 0.55, 0, s * -0.06));   // side fins, spread on the sand
    b.ball([s * 0.40, 0.045, -0.42], [0.20, 0.052, 0.13], 0.05, turned(s * 0.7, 0, s * -0.06));  // the small ones behind
  }
  b.ball([0.045, 0.475, 0.10], [0.055, 0.115, 0.28], 0.09, turned(0, 0.30, -0.35));       // the fin of its back, leaning a little
  b.ball([0.13, 0.40, -0.72], [0.048, 0.10, 0.17], 0.05, turned(-0.35, 0.3, -0.2));    // the small soft one near its tail
  b.ball([0.80, 0.155, -1.35], [0.055, 0.16, 0.34], 0.07, turned(PI - 1.45, 0.10, 0.55));   // the tail's two lobes, half laid down
  b.ball([0.74, 0.080, -1.47], [0.055, 0.14, 0.33], 0.05, turned(PI - 0.80, -0.02, 0.95));
  for (const s of [-1, 1]) for (const [x, y, z, q] of [[0.42, 0.125, 1.26, 0.075], [0.25, 0.068, 1.375, 0.038], [0.10, 0.068, 1.405, 0.038], [0.138, 0.258, 1.400, 0.042]]) b.ball([s * x, y, z], [q, q, q], 0.05);   // the soft pads its whiskers grow from
  // the lines of its face, in the head's frame (one side; the shader mirrors it): carried in onto the skin by bake
  const H = { o: [0, 0.20, 0.98], m: NOTURN }, ring = (a, y, R = 0.75) => [R * sin(a), y, 0.08 + R * cos(a)];
  const eye = Array.from({ length: 12 }, (_, i) => { const t = i / 11; return ring(0.60 + 0.50 * t, 0.138 - 0.046 * 4 * t * (1 - t)); });
  const mouth = Array.from({ length: 10 }, (_, i) => { const t = i / 9; return ring(1e-4 + 1.12 * t, -0.092 + 0.115 * t ** 2.8); });
  return {
    name: 'catfish', size: CAT.size, D: b.D, H, box: { lo: [-1.12, -0.10, -1.86], hi: [1.32, 0.92, 1.56] }, cell: 0.0325,
    breathAt: [0, 0.35, 0.15, 0.7, 0.6, 0.75], lines: [[eye, 0.0115], [mouth, 0.0085]],
    colour(x, y, z, c) {
      const X = abs(x);
      c[0] = 0.33; c[1] = 0.40; c[2] = 0.56;                                              // a slate blue back
      const n = sin(x * 7.1 + 2.3 * sin(z * 3.1)) * sin(z * 6.3 + 1.7 * sin(y * 8 + x * 4)) + 0.5 * sin(x * 15 + z * 9) * sin(z * 13 - y * 11);
      mix3(c, [0.17, 0.21, 0.34], sst(0.15, 0.55, n) * 0.75 * sst(0.20, 0.34, y));        // broad soft blotches
      const bel = 0.21 + 0.05 * sst(0.5, 1.1, z) + 0.02 * n;
      mix3(c, [0.95, 0.86, 0.80], sst(bel + 0.06, bel - 0.07, y) * sst(-1.25, -0.6, z));    // a pale belly and chin
      mix3(c, [0.98, 0.76, 0.74], sst(1.24, 1.38, z) * sst(0.30, 0.24, y) * 0.75);        // rosy lips
      mix3(c, [1.00, 0.62, 0.62], sst(0.15, 0.03, hypot(X - 0.52, (y - 0.225) * 1.3, z - 1.13)) * 0.75);   // cheeks
      const fin = max(sst(0.58, 0.72, X) * sst(0.14, 0.10, y) * (z > -0.1 ? 1 : 0), sst(0.500, 0.535, y), sst(-1.18, -1.36, z), z < -0.2 && z > -0.8 ? sst(0.28, 0.38, X) * sst(0.12, 0.09, y) : 0);
      mix3(c, [0.62, 0.56, 0.76], fin * 0.85);                                               // lilac fins
    },
  };
}
// its whiskers, each a line on the sand from its mouth (x, z; y: height over the sand, all in its own units), thick to thin
const WHISKERS = [
  { r: [0.030, 0.006], P: [[0.30, 0.15, 1.12], [0.40, 0.14, 1.26], [0.56, 0.10, 1.36], [0.78, 0.022, 1.42], [1.05, 0.012, 1.30], [1.28, 0.010, 1.02], [1.46, 0.010, 0.86], [1.70, 0.008, 0.92], [1.86, 0.006, 1.10]] },
  { r: [0.021, 0.005], P: [[0.22, 0.060, 1.24], [0.25, 0.050, 1.37], [0.32, 0.020, 1.52], [0.44, 0.010, 1.72], [0.66, 0.010, 1.86], [0.86, 0.008, 1.84], [1.02, 0.006, 1.96]] },
  { r: [0.019, 0.005], P: [[0.10, 0.060, 1.27], [0.10, 0.045, 1.41], [0.11, 0.014, 1.56], [0.06, 0.010, 1.76], [0.13, 0.010, 1.98], [0.30, 0.006, 2.12]] },
  { r: [0.016, 0.005], P: [[0.11, 0.190, 1.30], [0.135, 0.255, 1.39], [0.18, 0.300, 1.47], [0.25, 0.265, 1.57], [0.32, 0.150, 1.65], [0.40, 0.030, 1.71], [0.52, 0.008, 1.80]] },
];
// tubes for them, added to the body's mesh; floorY(x, z): the floor in its own units
function whiskers(floorY, D) {
  const pos = [], nrm = [], idx = [], col = [], lit = [], NS = 26, NA = 7;
  for (const s of [-1, 1]) for (const W of WHISKERS) {
    const k = 1 + 0.10 * s, c = new THREE.CatmullRomCurve3(W.P.map(([x, y, z], i) => { const f = i / W.P.length; return new V3(s * (x + 0.10 * f * f * s * sin(z * 5)), y, 1.24 + (z - 1.24) * (1 + (k - 1) * f)); }));   // (the two sides are not twins)
    const base = pos.length / 3, t = new V3(), p = new V3(), a = new V3(), b = new V3(), up = new V3(0, 1, 0);
    let out = 0; for (let u = 0; u < 0.6; u += 0.01) { c.getPoint(u, p); if (D(p.x, p.y + W.r[0] * 0.7, p.z) < W.r[0] * 0.5) out = u; }      // where it leaves the skin: darker there
    for (let i = 0; i <= NS; i++) {
      const u = i / NS, r = (W.r[0] + (W.r[1] - W.r[0]) * u ** 0.8) * (1 + 0.25 * (1 - sst(0, 0.16, u))); c.getPoint(u, p); c.getTangent(u, t); a.crossVectors(up, t).normalize(); b.crossVectors(t, a);
      const y = p.y + r * 0.7 + floorY(p.x, p.z);
      for (let j = 0; j < NA; j++) { const w = 2 * PI * j / NA, C = cos(w), S = sin(w), n = [a.x * C + b.x * S, a.y * C + b.y * S, a.z * C + b.z * S]; pos.push(p.x + r * n[0], y + r * n[1], p.z + r * n[2]); nrm.push(...n); const m = sst(out, out + 0.2, u), o = sst(out, out + 0.12, u); lit.push(30 + 190 * o, 20 + 235 * o); col.push(0.80 + 0.15 * m, 0.64 + 0.22 * m, 0.66 + 0.12 * m); }
    }
    for (let i = 0; i < NS; i++) for (let j = 0; j < NA; j++) { const A = base + i * NA + j, B = base + i * NA + (j + 1) % NA; idx.push(A, B, A + NA, B, B + NA, A + NA); }
  }
  return { pos, nrm, idx, col, lit };
}

// ---- the toys, in units of 100 m
function ball() { const D = (x, y, z) => hypot(x, y - 0.13, z) - 0.40; return { size: 100, D, H: { o: [0, 0.13, 0], m: NOTURN }, box: { lo: [-0.45, -0.30, -0.45], hi: [0.45, 0.56, 0.45] }, cell: 0.032, breathAt: [0, 0, 0, 1, 1, 1], lines: [], colour(x, y, z, c) { c[0] = 0.80; c[1] = 0.93; c[2] = 0.28; } }; }
function bone() {
  // two pairs of round ends and a waist; one end rests higher than the other
  const b = sculpt(), P = (x, z) => [x, 0.055 + 0.12 * z + 0.06 * x, z];
  b.limb(P(0, -0.58), P(0, 0), 0.185, 0.145, 0.1); b.limb(P(0, 0), P(0, 0.58), 0.145, 0.185, 0.1);
  for (const s of [-1, 1]) for (const e of [-1, 1]) b.ball(P(s * 0.225, e * 0.64), [0.225, 0.215, 0.225], 0.07);
  return { size: 100, D: b.D, H: { o: [0, 0.1, 0], m: NOTURN }, box: { lo: [-0.50, -0.28, -0.92], hi: [0.50, 0.44, 0.92] }, cell: 0.036, breathAt: [0, 0, 0, 1, 1, 1], lines: [], colour(x, y, z, c) { c[0] = 0.98; c[1] = 0.88; c[2] = 0.72; } };
}
// how far a place of the ball (a unit direction) is from its seam, signed by its side
const SEAM = Array.from({ length: 240 }, (_, i) => { const t = i / 240 * 2 * PI, a = 0.72, b = 0.28; return new V3(a * cos(t) + b * cos(3 * t), a * sin(t) - b * sin(3 * t), 2 * sqrt(a * b) * sin(2 * t)); });
function seamAt(n) {
  let best = 9, k = 0; for (let i = 0; i < SEAM.length; i++) { const d = n.distanceToSquared(SEAM[i]); if (d < best) { best = d; k = i; } }
  const p = SEAM[k], t = SEAM[(k + 1) % 240].clone().sub(SEAM[(k + 239) % 240]).normalize(), side = new V3().crossVectors(p, t);
  return side.dot(n.clone().sub(p));
}

// ---------------------------------------------------------------- GLSL shared by all of them
export const LK = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}`;
export const PUT = /* glsl */`
uniform vec3 uAt; uniform vec3 uX, uY, uZ;
uniform vec4 uSea;
vec3 put(vec3 L) { return uAt + uX * L.x + uY * L.y + uZ * L.z; }              // a place of the lake's axes, from the camera
float over(vec3 L) { return L.y + dot(L.xz, L.xz) / (2. * uSea.z); }            // its height over the water's level
vec3 dirL(vec3 n) { return uX * n.x + uY * n.y + uZ * n.z; }
`;
export const LIGHT = /* glsl */`
${LAKE_GLSL}
uniform vec3 uX, uY, uZ;
// where the sun's ray that lights a point came through the surface, on the lake's plane: the lines of light follow it
vec2 lineAt(vec3 L, float hp) { return L.xz - vec2(dot(uSun, uX), dot(uSun, uZ)) * (hp / max(dot(uSun, uY), .2)); }
// LIFT: how much of the light the depth takes is given back to what lives here, so that a big shape still has its colours far down
// (a share of the LAKE's own loss, LAKE_KD, so that it can never be a gain: counted on the sea's KD, the weed and the pebbles
// 130 m down were lit 10 times the sun in red and glowed)
const float LIFT = .62;
vec3 sunIn(vec3 L, float hp, float d, float upN) {
  vec2 q = lineAt(L, hp);
  d = mix(120., d, ss(.3, .8, upN));                                     // (on a steep side the lines would be drawn out: none there)
  // the fine lines blur with distance; a broad slow net of light stays on big things
  float slow = texture(uWaterTex, q / 47.).r + texture(uWaterTex, q.yx / 71. + .3).r;
  return lakeSun(q, hp, d) * exp(-LIFT * LAKE_KD * min(hp, 0.)) * mix(.95, .62 + .24 * slow * slow, ss(.15, .8, upN));
}
// what is rosy keeps a little of its own colour, far down where the sun's red is gone
vec3 rosy(vec3 alb) { return vec3(1., .22, .42) * max(alb.r - max(alb.g, .72 * alb.b), 0.) * .60; }
// the glow of the water all round: blue, softer than the sun's loss with depth, so that the floor is never black
vec3 fillIn(float up, float hp) { return vec3(.62, .72, .86) * exp(KD * min(hp, 0.) * vec3(.17, .30, .34)) * (.66 + .34 * up) * 1.15; }
`;

// ---------------------------------------------------------------- the great catfish's picture
const CAT_VERT = /* glsl */`
${LK}${PUT}
in vec3 aCol; in vec3 aLit;
uniform vec3 uO; uniform mat3 uM; uniform vec2 uBr;   // its place and axes in the lake's; its size, its breath 0..1
out vec3 vL; out vec3 vWp; out vec3 vN; out vec3 vM; out vec3 vC; out vec2 vLit; out vec4 vP;
void main() {
  vec3 p = position + normal * (.026 * uBr.y * aLit.z), L = uO + uM * (p * uBr.x);
  vL = position; vM = normal; vC = aCol * aCol; vLit = aLit.xy; vN = dirL(uM * normal);
  vP = vec4(L, over(L)); vWp = put(L);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
const CAT_FRAG = /* glsl */`
${LK}${OUT}${LIGHT}
uniform vec2 uBr;
uniform vec3 uHeadO; uniform vec4 uMk[NMK];           // the lines of its face, point after point (w: half width; below 0: a new line starts)
in vec3 vL; in vec3 vWp; in vec3 vN; in vec3 vM; in vec3 vC; in vec2 vLit; in vec4 vP;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), m = normalize(vM), p = vL, alb = vC;
  // a smooth wet skin: soft marbling at three sizes
  vec3 w = abs(m); w *= w; w /= w.x + w.y + w.z; vec3 q = p * uBr.x;
  vec4 t0 = texture(uMap, q.zy * .0042) * w.x + texture(uMap, q.xz * .0042) * w.y + texture(uMap, q.xy * .0042) * w.z;
  vec4 t1 = texture(uMap, q.zy * .027 + .3) * w.x + texture(uMap, q.xz * .027 + .3) * w.y + texture(uMap, q.xy * .027 + .3) * w.z;
  vec4 t2 = texture(uMap, q.zy * .31) * w.x + texture(uMap, q.xz * .31) * w.y + texture(uMap, q.xy * .31) * w.z;
  float near = 1. - ss(40., 160., d);
  alb *= .62 + .36 * t0.r + .28 * t1.g + .22 * (t2.a - .5) * near + .06;
  n = normalize(n + (uX * (t1.r - .5) + uZ * (t1.b - .5) + uY * (t2.g - .5) * near) * .16);
  // freckles that glow softly with its breath, along its flanks and over its brow
  vec2 g = vec2(p.z * 7.5, (p.y + abs(p.x) * .35) * 9.), gi = floor(g), gf = g - gi - .5;
  float h = h21(gi + step(0., p.x) * 31.), fr = length((gf - .5 * vec2(h21(gi + 5.3) - .5, h21(gi + 8.9) - .5)) / vec2(7.5, 9.)) * 8.;
  float dots = step(.36, h) * ss(.09 + .09 * h, .03 + .03 * h, fr) * ss(.26, .36, p.y) * ss(-1.1, -.7, p.z) * ss(1.12, .95, p.z);
  // the face: closed eyes, the long line of its mouth, two small nostrils
  vec3 f = p - uHeadO; f.x = abs(f.x); float line = 0.;
  if (dot(f, f) < .5) {
    float aa = max(.003, (fwidth(p.x) + fwidth(p.y) + fwidth(p.z)) * .5);
    for (int i = 1; i < NMK; i++) {
      vec4 e = uMk[i]; if (e.w <= 0.) continue;
      vec3 a = uMk[i - 1].xyz, ba = e.xyz - a, pa = f - a; float k = length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.));
      line = max(line, ss(e.w + aa, e.w - aa, k));
    }
    line = max(line, .8 * ss(.020, .012, length((f - vec3(.095, .085, .455)) * vec3(1., 1., .5))));
  }
  alb = mix(alb, vec3(.05, .05, .09), line * .92);
  float ndl = dot(n, uSun), up = dot(n, uY), ao = .30 + .70 * vLit.x;
  vec3 sun = sunIn(vP.xyz, vP.w, d, dot(n, uY)), fill = fillIn(up, vP.w);
  vec3 c = alb * (sun * (1.5 * sat(ndl * .85 + .15) * vLit.y) + fill * ao);
  float rim = pow(sat(1. + dot(n, rd)), 3.);
  c += fill * rim * .35 * ao + sun * .30 * vLit.y * pow(max(dot(n, normalize(uSun - rd)), 0.), 24.);
  c += vec3(.30, .72, .68) * dots * (.22 + .60 * uBr.y) + rosy(alb) * vLit.x;
  c = lakeMedium(c, vWp, vP.w, uY);
  fragColor = fin(c);
}`;
// the soft dark under a thing that lies on the floor
const SHEET_VERT = /* glsl */`
${LK}${PUT}
in float aDark; out float vD; out vec3 vWp; out float vH;
void main() { vec3 L = position; vH = over(L); vWp = put(L); vD = aDark; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp * .994, 1.); }`;
const SHEET_FRAG = /* glsl */`
${LK}${OUT}${LIGHT}
in float vD; in vec3 vWp; in float vH;
void main() {
  if (vD < .01) discard;
  vec3 c = vec3(.10, .12, .15) * fillIn(1., vH);
  c = lakeMedium(c, vWp, vH, uY);
  fragColor = vec4(c, .80 * vD);
}`;

// ---------------------------------------------------------------- the toys' picture
const TOY_VERT = /* glsl */`
${LK}${PUT}
in vec3 aLoc; in vec4 aLit;                           // its place in its own units; the sky it sees, the sun, its seam (0..1, the line at .5), 1: the ball
out vec3 vL; out vec3 vWp; out vec3 vN; out vec4 vLit; out vec4 vP;
void main() { vec3 L = position; vL = aLoc; vLit = aLit; vN = dirL(normal); vP = vec4(L, over(L)); vWp = put(L); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.); }`;
const TOY_FRAG = /* glsl */`
${LK}${OUT}${LIGHT}
in vec3 vL; in vec3 vWp; in vec3 vN; in vec4 vLit; in vec4 vP;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), q = vL * 100., alb; float up = dot(n, uY);
  vec3 w = abs(n); w *= w; w /= w.x + w.y + w.z;
  vec4 t0 = texture(uMap, q.zy * .009) * w.x + texture(uMap, q.xz * .009) * w.y + texture(uMap, q.xy * .009) * w.z;
  vec4 t1 = texture(uMap, q.zy * .08) * w.x + texture(uMap, q.xz * .08) * w.y + texture(uMap, q.xy * .08) * w.z;
  vec3 q2 = vec3(q.x + .6 * q.z, q.y + .3 * q.x, q.z - .6 * q.x) * .37;             // (a second, turned reading, so that no repeat shows)
  vec4 t2 = .5 * (texture(uMap, q.zy * .19) + texture(uMap, q2.zy)) * w.x + .5 * (texture(uMap, q.xz * .19) + texture(uMap, q2.xz)) * w.y + .5 * (texture(uMap, q.xy * .19) + texture(uMap, q2.xy)) * w.z;
  float near = 1. - ss(30., 140., d), fuzz = 0.;
  if (vLit.w > .5) {
    // felt, and the pale seam pressed into it
    float s = abs(vLit.z - .5) * 40., aa = fwidth(s) + .12, seam = ss(1.75 + aa, 1.75 - aa, s);      // (metres from its line)
    alb = vec3(.80, .93, .24) * (.80 + .10 * t1.r + .38 * (t2.g - .4) * near + .22 * t0.g);
    alb *= 1. - .35 * ss(4.2, 1.8, s);
    alb = mix(alb, vec3(.97, .97, .92) * (.92 + .12 * t1.g), seam); fuzz = 1. - seam;
  } else {
    alb = vec3(.99, .87, .70) * (.78 + .20 * t0.r + .14 * t1.g);
    alb = mix(alb, vec3(.86, .62, .45), .45 * ss(.55, .75, t0.g));
    alb *= 1. - .22 * ss(.62, .80, t1.a);                                         // small bites
  }
  // moss on what looks up, and sand that climbed its foot
  float ms = ss(.60, .72, up * .42 + t0.b * .42 + t1.r * .16 + .06 * (t2.r - .5));
  alb = mix(alb, mix(vec3(.07, .24, .10), vec3(.26, .50, .20), t1.g * .6 + t2.r * .4), ms * .92);
  alb = mix(alb, vec3(.86, .80, .66) * (.85 + .3 * t2.g), ss(.085, .02, vL.y + .07 * (t1.g - .5)));
  n = normalize(n + (uX * (t2.r - .5) + uZ * (t2.b - .5) + uY * (t1.r - .5)) * (.14 + .22 * ms));
  vec3 sun = sunIn(vP.xyz, vP.w, d, dot(n, uY)), fill = fillIn(up, vP.w); float ao = .28 + .72 * vLit.x, rim = pow(sat(1. + dot(n, rd)), 2.5);
  vec3 c = alb * (sun * (1.5 * sat(dot(n, uSun) * .85 + .15) * vLit.y) + fill * ao * (1. + .7 * rim * fuzz));
  c = lakeMedium(c, vWp, vP.w, uY);
  fragColor = fin(c);
}`;

// ---------------------------------------------------------------- the catfish that swim
// One fish, a unit long, its nose at z = +.5. aP: what a vertex is (x: 0 body, 1 a fin, 2 a whisker, 3 the tail; y: how far out on it)
function swimmerGeometry(n) {
  const P = [], N = [], A = [], I = [], v = (x, y, z, nx, ny, nz, k, o = 0) => { P.push(x, y, z); N.push(nx, ny, nz); A.push(k, o); return P.length / 3 - 1; };
  // its outline: [from the nose, half width, height of its top, of its belly]
  const O = [[0.003, 0.058, 0.006, -0.020], [0.014, 0.100, 0.018, -0.032], [0.04, 0.132, 0.034, -0.044], [0.08, 0.152, 0.050, -0.054], [0.14, 0.158, 0.068, -0.064], [0.21, 0.146, 0.083, -0.076], [0.29, 0.122, 0.092, -0.084], [0.38, 0.098, 0.090, -0.082], [0.48, 0.076, 0.080, -0.066], [0.58, 0.058, 0.068, -0.052], [0.68, 0.043, 0.057, -0.043], [0.77, 0.029, 0.049, -0.037], [0.84, 0.018, 0.045, -0.035], [0.90, 0.007, 0.044, -0.035]];
  const NA = 16;
  O.forEach(([u, hw, t, b], i) => { const e = O[min(i + 1, O.length - 1)], f = O[max(i - 1, 0)], sl = (e[1] - f[1]) / max(e[0] - f[0], 1e-3);
    for (let j = 0; j < NA; j++) { const a = 2 * PI * j / NA, c = cos(a), s = sin(a), m = (t + b) / 2, hh = (t - b) / 2, x = hw * Math.sign(c) * abs(c) ** 0.85; const l = hypot(c * hh, s * hw, sl * 0.04) || 1; v(x, m + hh * s, 0.5 - u, c * hh / l, s * hw / l, sl * 0.04 / l, 0); } });
  for (let i = 0; i + 1 < O.length; i++) for (let j = 0; j < NA; j++) { const a = i * NA + j, b = i * NA + (j + 1) % NA; I.push(a, a + NA, b, b, a + NA, b + NA); }
  const nose = v(0, -0.004, 0.5, 0, 0, 1, 0); for (let j = 0; j < NA; j++) I.push(nose, j, (j + 1) % NA);
  // a fin: a fan of points from its root (a line) to its edge, both given as lists of places
  const line = (Q, n) => { const c = new THREE.CatmullRomCurve3(Q.map((p) => new V3(...p))); return Array.from({ length: n }, (_, i) => c.getPoint(i / (n - 1)).toArray()); };
  const fan = (R0, E0, nn, k) => { const nE = E0.length * 3 - 1, R = line(R0, nE), E = line(E0, nE); const a = R.map((p) => v(...p, ...nn, k, 0)), m = R.map((p, i) => v(...p.map((q, c) => q + (E[i][c] - q) * 0.55), ...nn, k, 0.55)), e = E.map((p) => v(...p, ...nn, k, 1)); for (const [s, t] of [[a, m], [m, e]]) for (let i = 0; i + 1 < s.length; i++) I.push(s[i], t[i], s[i + 1], s[i + 1], t[i], t[i + 1]); };
  fan([[0, 0.040, -0.375], [0, 0.024, -0.385], [0, 0.004, -0.39], [0, -0.016, -0.385], [0, -0.033, -0.375]], [[0, 0.105, -0.480], [0, 0.138, -0.545], [0, 0.085, -0.575], [0, 0.004, -0.530], [0, -0.075, -0.575], [0, -0.126, -0.545], [0, -0.095, -0.480]], [1, 0, 0], 3);   // tail
  fan([[0, 0.090, 0.24], [0, 0.092, 0.19], [0, 0.092, 0.14], [0, 0.085, 0.09]], [[0, 0.155, 0.205], [0, 0.195, 0.135], [0, 0.170, 0.070], [0, 0.110, 0.045]], [1, 0, 0], 1);                                   // the back's fin
  fan([[0, 0.062, -0.13], [0, 0.055, -0.18], [0, 0.048, -0.22]], [[0, 0.080, -0.165], [0, 0.092, -0.225], [0, 0.066, -0.262]], [1, 0, 0], 1);                                                                   // the small one behind
  fan([[0, -0.052, -0.06], [0, -0.045, -0.14], [0, -0.036, -0.22], [0, -0.034, -0.29]], [[0, -0.088, -0.10], [0, -0.100, -0.18], [0, -0.092, -0.26], [0, -0.060, -0.33]], [1, 0, 0], 1);                         // under the tail
  for (const s of [-1, 1]) {
    fan([[s * 0.120, -0.035, 0.26], [s * 0.114, -0.040, 0.225], [s * 0.100, -0.045, 0.19]], [[s * 0.215, -0.058, 0.225], [s * 0.272, -0.070, 0.150], [s * 0.225, -0.072, 0.085], [s * 0.150, -0.066, 0.100]], [0, 1, 0], 1);
    fan([[s * 0.060, -0.062, 0.02], [s * 0.056, -0.060, -0.01], [s * 0.050, -0.056, -0.04]], [[s * 0.115, -0.090, -0.025], [s * 0.110, -0.090, -0.070], [s * 0.075, -0.080, -0.080]], [0, 1, 0], 1);
    // whiskers: thin tubes of three sides that sweep back: the long ones from the corners of its mouth, short ones on its nose and chin
    for (const [x0, y0, z0, ox, oy, L, r] of [[0.112, -0.010, 0.450, 0.23, -0.02, 0.56, 0.0100], [0.045, 0.014, 0.476, 0.09, 0.09, 0.20, 0.0062], [0.080, -0.036, 0.450, 0.09, -0.06, 0.27, 0.0070], [0.036, -0.034, 0.462, 0.03, -0.07, 0.22, 0.0062]]) {
      const b0 = P.length / 3, NS = 9;
      for (let i = 0; i <= NS; i++) { const u = i / NS, e = 1 - (1 - u) ** 2.2, x = s * (x0 + ox * e), y = y0 + oy * e, z = z0 + 0.05 * sin(u * 3) * (1 - u) - L * u * u ** 0.35, rr = r * (1 - 0.72 * u); for (let j = 0; j < 3; j++) { const a = 2.094 * j; v(x + rr * cos(a), y + rr * sin(a), z, cos(a), sin(a), 0, 2, u); } }
      for (let i = 0; i < NS; i++) for (let j = 0; j < 3; j++) { const a = b0 + i * 3 + j, b = b0 + i * 3 + (j + 1) % 3; I.push(a, a + 3, b, b, a + 3, b + 3); }
    }
  }
  const g = new THREE.InstancedBufferGeometry(); g.instanceCount = n;
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aP', new THREE.Float32BufferAttribute(A, 2)); g.setIndex(I);
  g.boundingSphere = new THREE.Sphere(new V3(), 1e12);
  return g;
}
const SWIM_VERT = /* glsl */`
${LK}${PUT}
in vec2 aP;
uniform vec4 uF1[NF]; uniform vec4 uF2[NF]; uniform vec4 uF3[NF];   // its place (lake axes) and length; which way it heads and how it bends; coat, phase, beat
out vec3 vL; out vec3 vWp; out vec3 vN; out vec4 vK; out vec4 vP;
void main() {
  vec4 a = uF1[gl_InstanceID], b = uF2[gl_InstanceID], c = uF3[gl_InstanceID];
  vec3 fw = b.xyz, rt = normalize(cross(vec3(0., 1., 0.), fw)), up = cross(fw, rt), p = position, n = normal;
  // it swims: a slow wave runs down its body, widest at its tail; its body follows the bend of its way
  float back = .5 - p.z, ph = back * 5. - uTime * c.z + c.y, amp = .008 + .085 * back * back;
  float off = sin(ph) * amp + b.w * back * back * .5, sl = -(cos(ph) * 5. * amp + sin(ph) * .17 * back) - b.w * back;
  if (aP.x > 1.5 && aP.x < 2.5) {                      // whiskers trail: a wave of their own, out of step on each side
    float s = sign(position.x), u = aP.y;
    p.x += (.030 * sin(uTime * .9 - u * 4. + c.y + s) + .012 * sin(uTime * 1.7 - u * 7. + s * 2.)) * u; p.y += .026 * u * sin(uTime * .7 - u * 3.5 + c.y * 2. + s * 1.3);
  } else if (aP.x > .5 && aP.x < 1.5) p.y += abs(position.x) * aP.y * .35 * sin(uTime * 1.1 + c.y + sign(position.x) * .4);   // side fins row
  p.x += off; n = normalize(vec3(n.x - 0. * sl, n.y, n.z + sl * n.x));
  vec3 L = a.xyz + (rt * p.x + up * p.y + fw * p.z) * a.w;
  vL = position; vK = vec4(aP, c.x, a.w); vP = vec4(L, over(L)); vN = dirL(rt * n.x + up * n.y + fw * n.z); vWp = put(L);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
const SWIM_FRAG = /* glsl */`
${LK}${OUT}${LIGHT}
in vec3 vL; in vec3 vWp; in vec3 vN; in vec4 vK; in vec4 vP;
void main() {
  float d = length(vWp), k = vK.x, h = vK.z; vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), p = vL;
  if (k > .5 && dot(n, rd) > 0.) n = -n;
  // four coats: slate, sand with spots, rose, cream
  vec3 top = h < .25 ? vec3(.27, .34, .50) : h < .5 ? vec3(.62, .50, .30) : h < .75 ? vec3(.86, .56, .62) : vec3(.88, .84, .74);
  vec3 low = vec3(.96, .90, .84);
  float t = texture(uMap, p.zy * vec2(1.7, 2.3) + h * 7.).r, t2 = texture(uMap, (p.zx + p.y) * 9. + h).g;
  vec3 alb = mix(low, top, ss(-.035, .012, p.y + .03 * (t - .5))) * (.82 + .3 * t);
  float spots = ss(.60, .68, texture(uMap, vec2(p.z, p.y + abs(p.x) * .8) * 3.1 + h * 3.).g) * ss(-.01, .03, p.y);
  alb = mix(alb, top * .42, spots * .8); alb *= .94 + .12 * t2;
  if (k > .5) alb = mix(top, low, .30 + .35 * vK.y) * (k > 1.5 && k < 2.5 ? 1.05 : .84 + .16 * sin(atan(abs(p.x) + abs(p.y), p.z + (k > 2.5 ? .30 : -.30)) * 60.) * ss(.6, .2, fwidth(p.z) * 60.));
  if (k < .5) {
    // its face: a small round eye with a light in it, a wide smile, a rosy cheek
    vec2 e = vec2(p.z - .402, p.y - .022); float s = step(.06, abs(p.x)), er = length(e), aa = fwidth(er) + 1e-4;
    alb = mix(alb, vec3(.96, .90, .70), s * ss(.0175 + aa, .0175 - aa, er));
    alb = mix(alb, vec3(.02, .02, .03), s * ss(.0135 + aa, .0135 - aa, er));
    alb = mix(alb, vec3(2.2), s * ss(.0042 + aa, .0042 - aa, length(e - vec2(.004, .006))));
    float z = .5 - p.z, my = -.012 + 1.6 * z * z * step(0., z), ml = abs(p.y - my), ma = fwidth(p.y - my) + 1e-4;
    alb = mix(alb, vec3(.10, .07, .10), .85 * ss(.0022 + ma, .0022 - ma, ml) * ss(.118, .108, z));
    alb = mix(alb, vec3(1., .50, .50), .45 * s * ss(.026, .008, length(vec2(p.z - .355, p.y + .004))));
  }
  float up = dot(n, uY); vec3 sun = sunIn(vP.xyz, vP.w, max(d, 62.), dot(n, uY)), fill = fillIn(up, vP.w);
  vec3 c = alb * (sun * 1.5 * (k > .5 ? .62 : sat(dot(n, uSun) * .75 + .25)) + fill);
  c += rosy(alb) * .7 + (fill * .4 + sun * .3) * pow(sat(1. + dot(n, rd)), 3.) * step(k, .5) + sun * .35 * pow(max(dot(n, normalize(uSun - rd)), 0.), 30.);
  c = lakeMedium(c, vWp, vP.w, uY);
  fragColor = fin(c);
}`;

// ---------------------------------------------------------------- weed and pebbles: a box that follows the camera
// the floor in GLSL (wampo.js's floorAt): uBowl = the bowl's radius, the bar's middle, 1 / its half sizes come in uBar
export const FLOOR_GLSL = /* glsl */`
uniform float uBowl; uniform vec4 uBar; uniform vec3 uCamL; uniform vec4 uKeep[NK];   // (uKeep: where big things lie: a place, 1 / half sizes)
float floorY(vec2 q) {
  float r2 = dot(q, q), h = r2 / (uBowl + sqrt(max(uBowl * uBowl - r2, 0.)));       // (the bowl's rise, written so that it keeps its precision)
  return max(h - uSea.x, min(uSea.y * (1. - length((q - uBar.xy) * uBar.zw)), .05 - r2 / (2. * uSea.z)));
}
float clearOf(vec2 q) { float k = 1.; for (int i = 0; i < NK; i++) { vec4 a = uKeep[i]; k *= ss(.82, 1.12, length((q - a.xy) * a.zw)); } return k; }
`;
const boxed = (n, base) => { const g = new THREE.InstancedBufferGeometry(); let seed = 77; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = rnd();
  for (const k in base) g.setAttribute(k, new THREE.Float32BufferAttribute(...base[k])); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new V3(), 1e12); return g; };
function weedGeometry(n) {
  const NS = 8, P = [], I = []; for (let i = 0; i < NS; i++) P.push(-1, i / NS, 0, 1, i / NS, 0); P.push(0, 1, 0);
  for (let i = 0; i + 1 < NS; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } I.push(NS * 2 - 2, NS * 2 - 1, NS * 2);
  const g = boxed(n, { position: [P, 3] }); g.setIndex(I); return g;
}
const WEED_VERT = /* glsl */`
${LK}${PUT}${FLOOR_GLSL}
in vec4 aSeed;
out vec2 vUv; out vec3 vWp; out vec3 vC; out vec3 vN; out vec4 vP;
void main() {
  // two boxes in one: a third of the ribbons stay close, the others reach far
  float BOX = aSeed.w < .36 ? 84. : 260.;
  vec2 q0 = aSeed.xy * BOX, rel = mod(q0 - uCamL.xz + BOX * .5, BOX) - BOX * .5, q = uCamL.xz + rel;
  // they grow in tufts: each leans towards its tuft's middle
  vec2 cell = floor(q / 9.), mid = (cell + .25 + .5 * vec2(h21(cell), h21(cell + 7.7))) * 9.; float kind = h21(cell + 3.1);
  q = mix(q, mid, .62);
  float fy = floorY(q), hp = fy + dot(q, q) / (2. * uSea.z), lush = textureLod(uMap, q / 330., 0.).r * .7 + textureLod(uMap, q / 90. + .4, 0.).g * .3;
  float r = length(q - uCamL.xz) / (BOX * .5);
  float grow = ss(1., .72, r) * ss(-4.5, -9., hp) * ss(-172., -160., hp) * ss(.42, .54, lush) * clearOf(q) * step(kind, .86);
  float tall = (kind < .5 ? 5. + 10. * aSeed.z : kind < .7 ? 2.5 + 3. * aSeed.z : 4. + 6. * aSeed.z) * (.7 + .6 * h21(cell + 1.3)) * grow, wide = kind < .5 ? .23 : kind < .7 ? .13 : .42;
  tall = min(tall, -hp * .8);
  if (grow < .02) { gl_Position = vec4(2., 2., 2., 1.); vUv = vec2(0.); vWp = vC = vN = vec3(0.); vP = vec4(0.); return; }
  float y = position.y, a = aSeed.z * 40. + aSeed.x * 9.;
  vec2 lean = normalize(q - mid + vec2(1e-3, 0.)) * .25, cur = vec2(.8, .6);
  // the water's slow come and go bends them, more towards the tip; a ripple runs up each
  float sw = sin(uTime * .55 + dot(q, vec2(.021, .034))) * .30 + .10 * sin(uTime * 1.25 + a - y * 3.);
  vec2 bnd = (lean + cur * (sw + .12)) * y * y + vec2(cos(a), sin(a)) * .05 * sin(y * 6. - uTime * 1.1 + a);
  vec3 L = vec3(q.x, fy - .5, q.y) + vec3(bnd.x, y * (1. - .30 * dot(bnd, bnd)), bnd.y) * tall;
  vec3 c = put(L), rt = vec3(cos(a + y * 1.4), 0., sin(a + y * 1.4));
  // (never quite edge on: a ribbon turns a little to the eye)
  vec3 eye = normalize(L - uCamL), face = normalize(cross(eye, vec3(0., 1., 0.))); rt = normalize(rt * sign(dot(rt, face) + 1e-4) + face * .9);
  float shape = kind < .7 ? pow(1. - y, .55) * (.45 + .75 * min(y * 3., 1.)) : sin(3.14159 * pow(y * .94 + .03, .7));
  vWp = c + dirL(rt) * (position.x * wide * shape * (.7 + .6 * aSeed.z) * max(1., length(c) * .004));
  vN = dirL(normalize(cross(rt, vec3(bnd.x * 2., 1., bnd.y * 2.)) + vec3(0., .7, 0.)));
  float hue = h21(cell + 5.9);
  vC = kind < .5 ? mix(vec3(.14, .42, .13), vec3(.42, .62, .16), hue) : kind < .7 ? vec3(.30, .60, .34) : hue < .6 ? vec3(1., .50, .62) : vec3(.86, .50, .82);
  vC *= .55 + .65 * y; vUv = vec2(position.x, y); vP = vec4(L, over(L));
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
const WEED_FRAG = /* glsl */`
${LK}${OUT}${LIGHT}
in vec2 vUv; in vec3 vWp; in vec3 vC; in vec3 vN; in vec4 vP;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN);
  vec3 alb = vC * (1.12 - .34 * ss(.25, .0, abs(vUv.x)));
  vec3 sun = sunIn(vP.xyz, vP.w, max(d, 58.), .5);
  float thru = pow(max(dot(rd, uSun), 0.), 3.);                  // light that comes through a leaf held against the sun
  vec3 c = alb * (sun * (.55 + .55 * abs(dot(n, uSun)) + 1.2 * thru) + fillIn(.6, vP.w) * (.45 + .55 * vUv.y)) + rosy(alb);
  c = lakeMedium(c, vWp, vP.w, uY);
  fragColor = fin(c);
}`;
const PEB_VERT = /* glsl */`
${LK}${PUT}${FLOOR_GLSL}
in vec4 aSeed;
out vec3 vWp; out vec3 vN; out vec3 vC; out vec4 vP; out float vS;
void main() {
  float BOX = aSeed.w < .5 ? 60. : 170.;
  vec2 rel = mod(aSeed.xy * BOX - uCamL.xz + BOX * .5, BOX) - BOX * .5, q = uCamL.xz + rel, cell = floor(q / 13.), mid = (cell + .3 + .4 * vec2(h21(cell + 2.), h21(cell + 4.4))) * 13.;
  q = mix(q, mid, .35);
  float fy = floorY(q), hp = fy + dot(q, q) / (2. * uSea.z), r = length(q - uCamL.xz) / (BOX * .5), s = (.2 + .9 * aSeed.z * aSeed.z * aSeed.z) * (BOX > 100. ? 1.5 : 1.);
  s *= ss(1., .75, r) * ss(-.5, -2., hp) * clearOf(q) * step(h21(cell + 9.1), .62);
  if (s < .02) { gl_Position = vec4(2., 2., 2., 1.); vWp = vN = vC = vec3(0.); vP = vec4(0.); vS = 0.; return; }
  float a = aSeed.w * 91., ca = cos(a), sa = sin(a); vec3 k = vec3(1., .52 + .2 * aSeed.x, .74 + .2 * aSeed.y), p = position * k, n = normalize(position / k);
  p.xz = mat2(ca, sa, -sa, ca) * p.xz; n.xz = mat2(ca, sa, -sa, ca) * n.xz;
  vec3 L = vec3(q.x, fy + s * .22, q.y) + p * s;
  vWp = put(L); vN = dirL(n); vP = vec4(L, over(L)); vS = p.y;
  float h = h21(cell * 1.7 + aSeed.z); vC = h < .3 ? vec3(.92, .90, .86) : h < .55 ? vec3(.62, .66, .74) : h < .8 ? vec3(.90, .72, .60) : vec3(.52, .62, .56);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
const PEB_FRAG = /* glsl */`
${LK}${OUT}${LIGHT}
in vec3 vWp; in vec3 vN; in vec3 vC; in vec4 vP; in float vS;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), alb = vC * (.78 + .4 * texture(uMap, vP.xz * .21 + vP.y * .13).r);
  vec3 sun = sunIn(vP.xyz, vP.w, d, .5);
  vec3 c = alb * (sun * 1.5 * sat(dot(n, uSun) * .85 + .15) + fillIn(dot(n, uY), vP.w) * (.35 + .65 * ss(-.35, .25, vS)));
  c = lakeMedium(c, vWp, vP.w, uY);
  fragColor = fin(c);
}`;

// ---------------------------------------------------------------- the bubbles of its sleep: a few with each breath out
const BUB_VERT = /* glsl */`
${LK}${PUT}
in vec4 aSeed; uniform vec3 uMouth;
out vec2 vUv; out vec3 vWp; out float vH; out float vA;
void main() {
  // one breath in PER seconds; each bubble belongs to one breath in three, and leaves a little after the others of it
  const float PER = 11.42; float n = floor(aSeed.x * 3.), t = mod(uTime - PER * .52 - n * PER - aSeed.y * 3.6, PER * 3.);
  float big = 1.6 + 6.5 * aSeed.z * aSeed.z, up = 5.2 * t + .5 * big * sin(t * 1.3 + aSeed.w * 6.), sz = big * ss(0., 1.6, t) * (1. + .006 * up);
  vec3 L = uMouth + vec3(aSeed.w - .5, 0., aSeed.x - .5) * 9. + vec3(sin(t * .8 + aSeed.w * 6.) * (1. + .05 * up), up, cos(t * .7 + aSeed.y * 6.) * (1. + .05 * up));
  vH = over(L); vA = ss(-1., -7., vH) * step(.01, sz); vec3 c = put(L), fw = normalize(c), rt = normalize(cross(uY, fw)), u2 = cross(fw, rt);
  float wb = .07 * sin(t * 3.1 + aSeed.z * 20.);
  vWp = c + (rt * position.x * (1. + wb) + u2 * position.y * (1. - wb)) * sz; vUv = position.xy;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
const BUB_FRAG = /* glsl */`
${LK}${OUT}${LIGHT}
in vec2 vUv; in vec3 vWp; in float vH; in float vA;
void main() {
  float r = length(vUv); if (r > 1. || vA < .01) discard;
  float d = length(vWp), aa = fwidth(r), rim = pow(r, 5.), gl = ss(.20, .10, length(vUv - vec2(-.38, .46))) + .5 * ss(.42, .3, length(vUv - vec2(.36, -.42))) * ss(.1, .4, r);
  vec3 c = vec3(.62, .90, 1.) * (fillIn(1., vH) * 1.5 + .12) * (.7 + 1.3 * gl);
  c = lakeMedium(c, vWp, vH, uY);
  fragColor = vec4(c, sat(.10 + .62 * rim + .8 * gl) * vA * ss(1., 1. - 2. * aa - .01, r));
}`;

// ---------------------------------------------------------------- all of it
// air: the koi's uniforms (wampo.js); opt: { floorAt(X, Z): the floor's height from the water's level (m), S: metres to a unit of the dog, V: the lake's numbers,
// pond(): ponds.js's texture, tier: the scenery tier }
export function createUnder(air, { floorAt, S, V, pond, tier }) {
  const group = new THREE.Group(); group.name = 'under the lake';
  const flY = (X, Z) => floorAt(X, Z) - (X * X + Z * Z) / (2 * V.lake);      // the floor in the lake's axes
  // a place on the floor and its axes there (up: away from the floor; z: the way `yaw` says)
  const lie = ({ X, Z, yaw, size }) => {
    const e = 20, up = new V3(flY(X - e, Z) - flY(X + e, Z), 2 * e, flY(X, Z - e) - flY(X, Z + e)).normalize(), z = new V3(sin(yaw), 0, cos(yaw)); z.addScaledVector(up, -z.dot(up)).normalize();
    const x = new V3().crossVectors(up, z), o = new V3(X, flY(X, Z), Z), at = (a, b, c, t = new V3()) => t.copy(o).addScaledVector(x, a * size).addScaledVector(up, b * size).addScaledVector(z, c * size);
    return { o, x, up, z, size, at, floor: (a, c) => { const p = at(a, 0, c); return (flY(p.x, p.z) - p.y) / size; } };
  };
  let places = null, PC = null, box = null, finds = null;      // (found at the first frame: wampo.js's floor is not ready before)
  const list = [], note = (name, mesh, more = {}) => { const g = mesh.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; mesh.frustumCulled = false; mesh.name = name; mesh.visible = false; group.add(mesh); const o = { name, mesh, triangles: n * (g.isInstancedBufferGeometry ? g.instanceCount : 1), draws: 1, ...more }; list.push(o); return o; };
  const mat = (vert, frag, uniforms, more = {}) => worldMaterial({ vert, frag, uniforms: { ...air, ...uniforms }, ...more });
  const sunL = (P) => { const s = G.uSun0.value, l = [air.uX, air.uY, air.uZ].map((u) => s.dot(u.value)), v = new V3(...l); return [v.dot(P.x), v.dot(P.up), v.dot(P.z)]; };

  // ---- the box round the camera, the swimmers, the bubbles: small, made when first shown
  const uBar = { value: new THREE.Vector4((DOG.lo[0] + DOG.hi[0]) / 2 * S, (DOG.lo[2] + DOG.hi[2]) / 2 * S, 1 / ((DOG.hi[0] - DOG.lo[0]) / 2 * S + 100), 1 / ((DOG.hi[2] - DOG.lo[2]) / 2 * S + 120)) };
  function start() {
    places = { catfish: lie(CAT), ball: lie(BALL), bone: lie(BONE) }; PC = places.catfish;
    finds = createFinds(air, { LK, PUT, LIGHT }, lie, PC.at(0, 0.95, 0.1)); group.add(finds.mesh, finds.beacons); places.boat = finds.boat; places.clam = finds.clam;   // the sunk toy boat, the clam (lakefinds.js)
    const keep = [[PC.at(0, 0, 0.35), 150, 210], [PC.at(0.45, 0, -1.2), 110, 110], [places.ball.o, 46, 46], [places.bone.o, 78, 78], ...finds.keep].map(([p, a, b]) => new THREE.Vector4(p.x, p.z, 1 / a, 1 / b));
    box = { uBowl: { value: V.Rc }, uBar, uKeep: { value: keep } };
    jobs.push([catfish, PC, finishCatfish], [ball, places.ball, finishToy], [bone, places.bone, finishToy]);
  }
  const uBr = { value: new THREE.Vector2(CAT.size, 0) };
  const NF = LOOPS.length, vecs = () => ({ value: LOOPS.map(() => new THREE.Vector4()) }), uF1 = vecs(), uF2 = vecs(), uF3 = vecs();
  let weed = null, pebbles = null, swim = null, bubbles = null, life = null;
  function small() {
    weed = note('lake weed', new THREE.Mesh(weedGeometry(3400), mat(WEED_VERT, WEED_FRAG, box, { side: THREE.DoubleSide, defines: { NK: box.uKeep.value.length } })));
    const ico = new THREE.IcosahedronGeometry(1, 1); pebbles = note('lake pebbles', new THREE.Mesh(boxed(420, { position: [ico.attributes.position.array, 3] }), mat(PEB_VERT, PEB_FRAG, box, { defines: { NK: box.uKeep.value.length } })));
    swim = note('lake catfish', new THREE.Mesh(swimmerGeometry(NF), mat(SWIM_VERT, SWIM_FRAG, { uF1, uF2, uF3 }, { side: THREE.DoubleSide, defines: { NF } })));
    const m = PC.at(0.05, 0.16, 1.52), q = boxed(18, { position: [[-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3] }); q.setIndex([0, 1, 2, 0, 2, 3]);
    bubbles = note('sleep bubbles', new THREE.Mesh(q, mat(BUB_VERT, BUB_FRAG, { uMouth: { value: m } }, { side: THREE.DoubleSide, transparent: true, depthWrite: false })));
    LOOPS.forEach((l, i) => uF3.value[i].set(l[9], i * 2.1, 0.7 + 42 / l[5], 0));
    // gardens, fish, jellies and light all over the ponds (lakelife.js)
    if (pond) { life = createLife(air, { LK, PUT, LIGHT, FLOOR: FLOOR_GLSL }, box, { tex: pond(), mid: [uBar.value.x, uBar.value.y], half: POND_HALF }, tier); group.add(life.group); }
  }
  // where a swimmer is at a time: out = its place (lake axes)
  const p0 = new V3(), p1 = new V3(), p2 = new V3();
  function swimAt(l, t, o) { const a = l[8] + t * l[6] / ((l[2] + l[3]) / 2), k = 1 + 0.06 * sin(a * 3 + l[8]), u = cos(a) * l[2] * k, w = sin(a) * l[3] * k, c = cos(l[4]), s = sin(l[4]), X = l[0] + u * c + w * s, Z = l[1] - u * s + w * c; return o.set(X, flY(X, Z) + l[7] + l[5] * 0.10 * sin(t * 0.13 + l[8] * 3), Z); }
  function school(t) {
    LOOPS.forEach((l, i) => {
      const e = l[5] * 0.4 / abs(l[6]); swimAt(l, t - e, p0); swimAt(l, t, p1); swimAt(l, t + e, p2);
      uF1.value[i].set(p1.x, p1.y, p1.z, l[5]);
      const ax = p1.x - p0.x, az = p1.z - p0.z, bx = p2.x - p1.x, bz = p2.z - p1.z, bend = (az * bx - ax * bz) / (hypot(ax, az) * hypot(bx, bz) || 1) * 2.4;    // (+: it turns to its right hand, x)
      p2.sub(p0).normalize(); uF2.value[i].set(p2.x, p2.y, p2.z, bend);
    });
  }

  // ---- the big shapes, a little at a time
  const jobs = [];
  const geo = (o, idx) => { const b = new THREE.BufferGeometry(); for (const k in o) b.setAttribute(k, new THREE.BufferAttribute(...o[k])); b.setIndex(new THREE.BufferAttribute(idx, 1)); b.boundingSphere = new THREE.Sphere(new V3(), 1e12); return b; };
  const sheetPos = (P, src) => { const o = new Float32Array(src.length), t = new V3(); for (let i = 0; i < src.length; i += 3) { P.at(src[i], 0, src[i + 2], t); o[i] = t.x; o[i + 1] = flY(t.x, t.z) + 0.3; o[i + 2] = t.z; } return o; };
  const sheetMat = () => mat(SHEET_VERT, SHEET_FRAG, {}, { transparent: true, depthWrite: false });
  function finishCatfish(R, A) {
    const W = whiskers(PC.floor, A.D), n = R.pos.length / 3, m = W.pos.length / 3, pos = new Float32Array((n + m) * 3), nrm = new Int16Array((n + m) * 4), col = new Uint8Array((n + m) * 4), lit = new Uint8Array((n + m) * 4), idx = new Uint16Array(R.idx.length + W.idx.length);
    pos.set(R.pos); pos.set(W.pos, n * 3); nrm.set(R.nrm); col.set(R.col); lit.set(R.light); idx.set(R.idx); for (let i = 0; i < W.idx.length; i++) idx[R.idx.length + i] = W.idx[i] + n;
    for (let i = 0; i < m; i++) { for (let k = 0; k < 3; k++) { nrm[(n + i) * 4 + k] = W.nrm[i * 3 + k] * 32767; col[(n + i) * 4 + k] = 255 * sqrt(W.col[i * 3 + k]); } lit[(n + i) * 4] = W.lit[i * 2]; lit[(n + i) * 4 + 1] = W.lit[i * 2 + 1]; }
    const uM = new THREE.Matrix3().set(PC.x.x, PC.up.x, PC.z.x, PC.x.y, PC.up.y, PC.z.y, PC.x.z, PC.up.z, PC.z.z);
    note('the great catfish', new THREE.Mesh(geo({ position: [pos, 3], normal: [nrm, 4, true], aCol: [col, 4, true], aLit: [lit, 4, true] }, idx),
      mat(CAT_VERT, CAT_FRAG, { uO: { value: PC.o }, uM: { value: uM }, uBr, uHeadO: { value: new V3(...A.H.o) }, uMk: { value: R.marks } }, { defines: { NMK: R.marks.length } })), { ms: work.ms, worst: work.worst, frames: work.frames });
    note('its shadow', new THREE.Mesh(geo({ position: [sheetPos(PC, R.sheet.pos), 3], aDark: [R.sheet.dark, 1, true] }, R.sheet.idx), sheetMat()));
  }
  const toys = [];
  function finishToy(R, A, P) {
    toys.push([R, P]); if (toys.length < 2) return;
    const nv = toys.reduce((s, [r]) => s + r.pos.length / 3, 0), ni = toys.reduce((s, [r]) => s + r.idx.length, 0), pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), loc = new Float32Array(nv * 3), lit = new Float32Array(nv * 4), idx = new Uint32Array(ni);
    const ns = toys.reduce((s, [r]) => s + r.sheet.dark.length, 0), sp = new Float32Array(ns * 3), sd = new Uint8Array(ns), si = new Uint16Array(toys.reduce((s, [r]) => s + r.sheet.idx.length, 0));
    let v = 0, q = 0, sv = 0, sq = 0; const t = new V3(), tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.3, 0.9));
    for (const [r, p] of toys) {
      const isBall = p === places.ball;
      for (let i = 0; i < r.pos.length / 3; i++) {
        const x = r.pos[i * 3], y = r.pos[i * 3 + 1], z = r.pos[i * 3 + 2], a = r.nrm[i * 4] / 32767, b = r.nrm[i * 4 + 1] / 32767, c = r.nrm[i * 4 + 2] / 32767;
        p.at(x, y, z, t); pos.set([t.x, t.y, t.z], (v + i) * 3); t.set(0, 0, 0).addScaledVector(p.x, a).addScaledVector(p.up, b).addScaledVector(p.z, c).normalize(); nrm.set([t.x, t.y, t.z], (v + i) * 3); loc.set([x, y, z], (v + i) * 3);
        // (the seam's distance in metres / 40 + .5: a place's own side of the line, so that it stays sharp between corners)
        lit.set([r.light[i * 4] / 255, r.light[i * 4 + 1] / 255, isBall ? 0.5 + seamAt(t.set(x, y - 0.13, z).normalize().applyQuaternion(tilt)) : 0.5, isBall ? 1 : 0], (v + i) * 4);
      }
      for (let i = 0; i < r.idx.length; i++) idx[q + i] = r.idx[i] + v; v += r.pos.length / 3; q += r.idx.length;
      sp.set(sheetPos(p, r.sheet.pos), sv * 3); sd.set(r.sheet.dark, sv); for (let i = 0; i < r.sheet.idx.length; i++) si[sq + i] = r.sheet.idx[i] + sv; sv += r.sheet.dark.length; sq += r.sheet.idx.length;
    }
    note('the lost toys', new THREE.Mesh(geo({ position: [pos, 3], normal: [nrm, 3], aLoc: [loc, 3], aLit: [lit, 4] }, idx), mat(TOY_VERT, TOY_FRAG, {})), { ms: work.ms, worst: work.worst, frames: work.frames });
    note('their shadows', new THREE.Mesh(geo({ position: [sp, 3], aDark: [sd, 1, true] }, si), sheetMat()));
  }
  let work = null;
  function build(budget) {
    const t0 = performance.now();
    if (!work) { const [make, P, end] = jobs[0], A = make(); work = { A, P, end, run: bake(A, sunL(P), -A.size / (2 * V.Rc)), ms: 0, worst: 0, frames: 0 }; }
    let r; do r = work.run.next(); while (!r.done && performance.now() - t0 < budget);
    if (r.done) { work.end(r.value, work.A, work.P); jobs.shift(); }
    const t = performance.now() - t0; work.ms += t; work.worst = max(work.worst, t); work.frames++;
    for (const o of list) if (o.ms !== undefined && !o.done && r.done) { o.ms = work.ms; o.worst = work.worst; o.frames = work.frames; o.done = true; }
    if (r.done) work = null;
  }

  // each frame, after air's uAt, uX, uY, uZ, uCamL are set. alt: the camera's height over the world's ground (m)
  function update(dt, time, alt, st) {
    if (alt > BUILD) { group.visible = false; return; }
    if (!places) start();
    if (jobs.length) build(alt < 4000 ? 5 : 3);
    const c = air.uCamL.value, side = hypot(c.x, c.z), on = alt < SHOW && side < SHOW;
    group.visible = on; if (!on) return;
    if (!weed) small();
    for (const o of list) o.mesh.visible = true;
    // what is small shows only from in the water or just over it
    const low = air.uSea.value.w < 120 && side < 6000; weed.mesh.visible = pebbles.mesh.visible = low;   // (the ponds reach 5.5 km out)
    if (life) life.show(air.uSea.value.w < 150 && side < 6500, air.uSea.value.w);
    bubbles.mesh.visible = air.uSea.value.w < 400 && hypot(c.x - PC.o.x, c.z - PC.o.z) < 900;
    uBr.value.y = 0.5 - 0.5 * cos(time * 0.55);
    finds.update(dt, time, c, st);
    school(time);
  }
  // ---- the big finds are solid (space/index.js pushes the duck out, as from a rock): a swimmer went through the ball,
  // the bone, the sunk boat and the clam at full speed, the camera inside them. The sculpted ones by the very shape
  // their skin is made from; the boat's hull a long round, the clam a flat round (their sail and open shell let through)
  const SOLID = { catfish: catfish().D, ball: ball().D, bone: bone().D,
    boat: (x, y, z) => hypot(x + 0.012, y - 0.013, z - max(-0.40, min(0.40, z))) - 0.16,
    clam: (x, y, z) => { const a = x / 0.55, b = (y - 0.24) / 0.26, c = z / 0.62, k0 = sqrt(a * a + b * b + c * c), k1 = sqrt((a / 0.55) ** 2 + (b / 0.26) ** 2 + (c / 0.62) ** 2); return k0 * (k0 - 1) / max(k1, 1e-6); } };
  const sP = new V3();
  // p: a point in the lake's axes (m). Returns how far it is from the nearest big find's skin (m; below 0, inside) and
  // sets n to the way out from it (the lake's axes); 1e9 with nothing near
  function solid(p, n) {
    if (!places) return 1e9;
    let best = 1e9;
    for (const id in SOLID) {
      const pl = places[id], D = SOLID[id]; if (!pl) continue;
      const s = pl.size; sP.copy(p).sub(pl.o); const x = sP.dot(pl.x) / s, y = sP.dot(pl.up) / s, z = sP.dot(pl.z) / s;
      if (x * x + y * y + z * z > 4) continue;                    // (every shape fits within 2 of its sizes)
      const d = D(x, y, z) * s; if (d >= best) continue;
      best = d; const e = 0.01;
      n.set(0, 0, 0).addScaledVector(pl.x, D(x + e, y, z) - D(x - e, y, z)).addScaledVector(pl.up, D(x, y + e, z) - D(x, y - e, z)).addScaledVector(pl.z, D(x, y, z + e) - D(x, y, z - e)).normalize();
    }
    return best;
  }
  return { group, update, list, get places() { return places; }, loops: LOOPS, swimAt, flY, solid };
}
