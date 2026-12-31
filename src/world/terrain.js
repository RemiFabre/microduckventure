// ============================================================================
// The ground of the whole world: one endless height function, the same on the CPU (collisions, placing things)
// and on the GPU (geometry in the vertex shader, normals per pixel).
//
// It is built from one small tileable noise tile (value, gradient, a second noise), sampled at five scales and
// rotations. The vertex shader reads the tile with texelFetch and blends by hand, so its heights match the
// JavaScript ones to float precision; the fragment shader uses filtered reads (it only needs slopes and masks).
// Noise helpers after Abyssal Garden (MIT, Maksymilian Dendura).
// ============================================================================
import * as THREE from 'three';
import { ihash, floor, cos, sin, hypot, PI } from '../core/math.js';
import { biome, BIOME_SHAPE } from './land/biome.js';
import { skiCut, SKI_TERRAIN_GLSL } from '../version/ski_course.js'; // version: ski

export const WORLD = 65536, HALFW = WORLD / 2, SEAM = 2048;
export const wrapW = (v) => v - WORLD * Math.floor((v + HALFW) / WORLD);
// the shortest way from a to b on that world, per axis (for arrows, distances, the autopilot)
export const deltaW = (d) => d - WORLD * Math.round(d / WORLD);

export const TILE = 256;
const tile = new Float32Array(TILE * TILE * 4);

// tileable value-noise fbm: lattice hashes wrap at the period of each octave
const tnoise = (x, y, per, seed) => {
  const ix = floor(x), iy = floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const w = (v) => ((v % per) + per) % per;
  const a = ihash(w(ix), w(iy), seed), b = ihash(w(ix + 1), w(iy), seed), c = ihash(w(ix), w(iy + 1), seed), d = ihash(w(ix + 1), w(iy + 1), seed);
  return a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy;
};
const tfbm = (u, v, per, oct, seed) => {
  let a = 0.5, s = 0;
  for (let i = 0; i < oct; i++) { s += a * tnoise(u * per + i * 7.3, v * per + i * 3.1, per, seed + i * 17); per *= 2; a *= 0.5; }
  return s / (1 - 2 * a);
};
{
  const N = TILE, r = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N;
    r[i + N * j] = tfbm(u, v, 4, 6, 11);
    tile[(i + N * j) * 4 + 3] = tfbm(u, v, 8, 5, 301);
  }
  // normalise the value channel to span 0..1 (fbm of value noise bunches around 0.5)
  let lo = 1, hi = 0; for (const x of r) { if (x < lo) lo = x; if (x > hi) hi = x; }
  for (let k = 0; k < r.length; k++) r[k] = (r[k] - lo) / (hi - lo);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (i + N * j) * 4, w = (a) => (a + N) % N;
    tile[k] = r[i + N * j];
    tile[k + 1] = (r[w(i + 1) + N * j] - r[w(i - 1) + N * j]) * N * 0.5; // d/du
    tile[k + 2] = (r[i + N * w(j + 1)] - r[i + N * w(j - 1)]) * N * 0.5; // d/dv
  }
}

// ---------------------------------------------------------------- the five samples: wavelength (m), rotation, offset
const SM = [
  { L: 9000, th: 0.35, ou: 0.13, ov: 0.71 }, // K: where the land is
  { L: 2600, th: 0.0, ou: 0.37, ov: 0.19 },  // A: the big relief
  { L: 900, th: 0.9, ou: 0.61, ov: 0.43 },   // M: where the rock mesas stand
  { L: 211, th: 1.7, ou: 0.07, ov: 0.83 },   // C: medium relief, edges
  { L: 17, th: 0.5, ou: 0.29, ov: 0.57 },    // E: small bumps
].map((s) => ({ ...s, c: cos(s.th) / s.L, s: sin(s.th) / s.L }));
// Far from home (beyond QR0 metres) a slower, wider noise raises and lowers the land, so the islands stop repeating
// every 9 km (seen from high up they were a lattice). Within QR0 of home nothing changes.
const QS = { L: 31000, th: 1.23, ou: 0.47, ov: 0.31 }; QS.c = cos(QS.th) / QS.L; QS.s = sin(QS.th) / QS.L;
const QR0 = 3500, QR1 = 9000, QW = 0.6, QB = 0.56;
// world origin of the game inside the noise (chosen at start so that the start is a quiet open sea floor)
const OFF = { x: 0, z: 0 };

// CPU tile read: value + gradient (bilinear, same texel convention as the GPU)
const T4 = new Float64Array(4);
function tileAt(u, v) {
  const x = u * TILE - 0.5, y = v * TILE - 0.5, ix = floor(x), iy = floor(y), fx = x - ix, fy = y - iy;
  const i0 = ix & 255, j0 = iy & 255, i1 = (i0 + 1) & 255, j1 = (j0 + 1) & 255;
  const a = (i0 + TILE * j0) * 4, b = (i1 + TILE * j0) * 4, c = (i0 + TILE * j1) * 4, d = (i1 + TILE * j1) * 4;
  for (let k = 0; k < 4; k++) {
    const p = tile[a + k] + (tile[b + k] - tile[a + k]) * fx, q = tile[c + k] + (tile[d + k] - tile[c + k]) * fx;
    T4[k] = p + (q - p) * fy;
  }
}
// dual numbers [value, d/dx, d/dz] in preallocated triples
const D = Array.from({ length: 5 }, () => new Float64Array(4));
function samples(x, z) {
  x += OFF.x; z += OFF.z;
  for (let k = 0; k < 5; k++) {
    const s = SM[k]; tileAt(s.c * x - s.s * z + s.ou, s.s * x + s.c * z + s.ov);
    const d = D[k]; d[0] = T4[0]; d[1] = T4[1] * s.c + T4[2] * s.s; d[2] = -T4[1] * s.s + T4[2] * s.c; d[3] = T4[3];
  }
}
const ss = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const dss = (a, b, x) => { x = (x - a) / (b - a); return x <= 0 || x >= 1 ? 0 : 6 * x * (1 - x) / (b - a); };

const SH = new Float64Array(6), RL = BIOME_SHAPE.relief, LD = BIOME_SHAPE.land, FD = 8;
const reliefOf = (b) => b[0] * RL[0] + b[1] * RL[1] + b[2] * RL[2] + b[3] * RL[3];
const landOf = (b) => b[0] * LD[0] + b[1] * LD[1] + b[2] * LD[2] + b[3] * LD[3];
function shapeAt(x, z) {
  let b = biome(x, z);
  if (b[0] >= 1) { SH[0] = 1; SH[1] = SH[2] = SH[3] = SH[4] = SH[5] = 0; return; }
  SH[0] = reliefOf(b); SH[1] = landOf(b);
  b = biome(x + FD, z); let r1 = reliefOf(b), l1 = landOf(b); b = biome(x - FD, z); SH[2] = (r1 - reliefOf(b)) / (2 * FD); SH[4] = (l1 - landOf(b)) / (2 * FD);
  b = biome(x, z + FD); r1 = reliefOf(b); l1 = landOf(b); b = biome(x, z - FD); SH[3] = (r1 - reliefOf(b)) / (2 * FD); SH[5] = (l1 - landOf(b)) / (2 * FD);
}

export const PIT = { x: -155, z: -41, r0: 5, r1: 18, r2: 34, depth: 70, top: -48, steps: [[10, 18, 53], [5, 17, 12], [12, 34, 5]] };
export const pitDist = (x, z) => other ? 1e9 : hypot(deltaW(x - PIT.x), deltaW(z - PIT.z));
const pitAt = (d) => { let h = 0; for (const [a, b, m] of PIT.steps) h += m * (1 - ss(a, b, d)); return h; };
// how many metres the pit takes off the floor at (x, z)
export function pitDrop(x, z) { const d = pitDist(x, z); return d >= PIT.r2 ? 0 : pitAt(d); }
// how deep in the pit a point is: 0 at the level of the floor around it (and anywhere else), 1 near the bottom
export function pitDark(x, y, z) { return y >= PIT.top || pitDist(x, z) > PIT.r2 ? 0 : ss(0, 0.77 * PIT.depth, PIT.top - y); }
function cutPit(x, z) {
  const dx = x - PIT.x, dz = z - PIT.z, d2 = dx * dx + dz * dz; if (d2 >= PIT.r2 * PIT.r2) return O[0];
  const d = Math.sqrt(d2); let g = 0; for (const [a, b, m] of PIT.steps) g += m * dss(a, b, d);
  g /= Math.max(d, 1e-6); O[1] += g * dx; O[2] += g * dz;
  return O[0] -= pitAt(d);
}

// The terrain. Fills O = [height, dh/dx, dh/dz, mesa mask, land mask]. Keep in step with TERRAIN_GLSL below.
export const O = new Float64Array(5);
let other = null; // another world's ground, when the duck is on a moon or a planet: (x, z) -> height, fills O
export function setGround(fn) { other = fn || null; }
const ACC = new Float64Array(5), HH = new Float64Array(4);
export function terrain(x, z) {
  if (other) return other(x, z, O);
  x = wrapW(x); z = wrapW(z);
  shapeAt(x, z);
  const ax = HALFW - Math.abs(x), az = HALFW - Math.abs(z);
  if (ax >= SEAM && az >= SEAM) { core(x, z); cutPit(x, z); return skiCut(x, z, O); } // version: ski
  // the seam: this side and the image from the other side, half and half at the edge
  const tx = ax < SEAM ? ax / SEAM : 1, tz = az < SEAM ? az / SEAM : 1;
  const wx = 0.5 + 0.5 * tx * tx * (3 - 2 * tx), wz = 0.5 + 0.5 * tz * tz * (3 - 2 * tz);
  const dwx = ax < SEAM ? -Math.sign(x) * 3 * tx * (1 - tx) / SEAM : 0, dwz = az < SEAM ? -Math.sign(z) * 3 * tz * (1 - tz) / SEAM : 0;
  const x2 = x - Math.sign(x) * WORLD, z2 = z - Math.sign(z) * WORLD;
  ACC.fill(0); HH.fill(0);
  for (let k = 0; k < 4; k++) {
    const w = (k & 1 ? 1 - wx : wx) * (k & 2 ? 1 - wz : wz);
    if (w <= 0) continue;
    HH[k] = core(k & 1 ? x2 : x, k & 2 ? z2 : z);
    for (let i = 0; i < 5; i++) ACC[i] += w * O[i];
  }
  ACC[1] += dwx * (wz * (HH[0] - HH[1]) + (1 - wz) * (HH[2] - HH[3]));
  ACC[2] += dwz * (wx * (HH[0] - HH[2]) + (1 - wx) * (HH[1] - HH[3]));
  for (let i = 0; i < 5; i++) O[i] = ACC[i];
  return O[0];
}
function core(x, z) {
  samples(x, z);
  const K = D[0], A = D[1], M = D[2], C = D[3], E = D[4];
  // rolling sea floor
  let h = -46 + 24 * (A[0] - 0.5) + 5 * (C[0] - 0.5) + 0.45 * (E[0] - 0.5);
  let hx = 24 * A[1] + 5 * C[1] + 0.45 * E[1], hz = 24 * A[2] + 5 * C[2] + 0.45 * E[2];
  // rock mesas: steep-sided plateaus with rough tops
  const mv = M[0] + 0.22 * (C[0] - 0.5), mm = ss(0.6, 0.665, mv), dm = dss(0.6, 0.665, mv);
  const mh = 13 + 30 * A[3] + 7 * (C[0] - 0.5) + 1.3 * (E[0] - 0.5);
  h += mm * mh;
  hx += dm * (M[1] + 0.22 * C[1]) * mh + mm * (7 * C[1] + 1.3 * E[1]);
  hz += dm * (M[2] + 0.22 * C[2]) * mh + mm * (7 * C[2] + 1.3 * E[2]);
  const dk = ss(15, 40, -h), dg = 1 + 15 * dss(15, 40, -h); h -= 15 * dk; hx *= dg; hz *= dg;
  // land: the sea floor climbs out of the water into islands with hills
  let kq = 0, kqx = 0, kqz = 0; const r2 = x * x + z * z;
  if (r2 > QR0 * QR0) {
    const r = Math.sqrt(r2), w = QW * ss(QR0, QR1, r), dw = QW * dss(QR0, QR1, r) / r, X = x + OFF.x, Z = z + OFF.z;
    tileAt(QS.c * X - QS.s * Z + QS.ou, QS.s * X + QS.c * Z + QS.ov);
    const q = T4[0] - QB, qx = T4[1] * QS.c + T4[2] * QS.s, qz = -T4[1] * QS.s + T4[2] * QS.c;
    kq = w * q; kqx = w * qx + dw * x * q; kqz = w * qz + dw * z * q;
  }
  // the biome's shape: more or less land (added to the land field), higher or lower relief (a factor on the hills)
  const kv = K[0] + 0.1 * (A[0] - 0.5) + kq + SH[1], lm = ss(0.6, 0.72, kv), dl = dss(0.6, 0.72, kv);
  const hl = ss(0.7, 0.95, kv), dhl = dss(0.7, 0.95, kv);
  const hill = 95 * hl + 16 * (A[0] - 0.5) * hl + 9 * (C[0] - 0.5) * (0.25 + hl);
  const lh = 3 + SH[0] * hill + 0.6 * (E[0] - 0.5);
  const kx = K[1] + 0.1 * A[1] + kqx + SH[4], kz = K[2] + 0.1 * A[2] + kqz + SH[5];
  const hillx = (95 + 16 * (A[0] - 0.5) + 9 * (C[0] - 0.5)) * dhl * kx + 16 * hl * A[1] + 9 * (0.25 + hl) * C[1];
  const hillz = (95 + 16 * (A[0] - 0.5) + 9 * (C[0] - 0.5)) * dhl * kz + 16 * hl * A[2] + 9 * (0.25 + hl) * C[2];
  const lhx = SH[0] * hillx + SH[2] * hill + 0.6 * E[1], lhz = SH[0] * hillz + SH[3] * hill + 0.6 * E[2];
  O[1] = hx + (lhx - hx) * lm + (lh - h) * dl * kx;
  O[2] = hz + (lhz - hz) * lm + (lh - h) * dl * kz;
  O[0] = h + (lh - h) * lm;
  O[3] = mm * (1 - lm); O[4] = lm;
  return O[0];
}
export const heightAt = (x, z) => terrain(x, z);

// where kelp forests grow: 0..1 (the same function exists in GLSL as kelpDens)
const KD_ = { L: 420, c: cos(0.4) / 420, s: sin(0.4) / 420, ou: 0.31, ov: 0.77 };
export function kelpDensity(x, z) {
  x = wrapW(x); z = wrapW(z);
  const X = x + OFF.x, Z = z + OFF.z;
  tileAt(KD_.c * X - KD_.s * Z + KD_.ou, KD_.s * X + KD_.c * Z + KD_.ov);
  const clear = ss(14, 36, hypot(x, z)); // the start is a clearing, with kelp standing round it // sea pass
  return ss(0.47, 0.6, T4[3]) * clear * ss(PIT.r2, PIT.r2 + 18, pitDist(x, z)); // none in the pit, few around it
}
// where the sea floor's small plants grow and which kind (src/sea/flora.js places them; the floor's shader tints the // sea pass
// ground under them with the same field, floraF in GLSL): FL = [density 0..1, kind 0..1, hue 0..1] // sea pass
const FA = { c: cos(2.3) / 110, s: sin(2.3) / 110, ou: 0.53, ov: 0.11 }, FB = { c: cos(0.8) / 170, s: sin(0.8) / 170, ou: 0.21, ov: 0.67 }; // sea pass
export const FL = new Float64Array(3); // sea pass
export function floraField(x, z) { // sea pass
  x = wrapW(x); z = wrapW(z); const X = x + OFF.x, Z = z + OFF.z, h = 1 - ss(14, 34, hypot(x, z)); // (fuller and more colourful round the start) sea pass
  tileAt(FA.c * X - FA.s * Z + FA.ou, FA.s * X + FA.c * Z + FA.ov); FL[0] = ss(0.5 - 0.12 * h, 0.62 - 0.12 * h, T4[3]); // sea pass
  tileAt(FB.c * X - FB.s * Z + FB.ou, FB.s * X + FB.c * Z + FB.ov); FL[1] = T4[0] + 0.2 * h; FL[2] = T4[3]; // sea pass
} // sea pass
export const FLORA_GLSL = /* glsl */` // sea pass
vec3 floraF(vec2 pw0) {
  vec2 pw = pw0 - ${WORLD}. * floor((pw0 + ${HALFW}.) / ${WORLD}.), p = pw + uTerrOff;
  float a = texture(uNoiseH, vec2(${FA.c} * p.x - ${FA.s} * p.y, ${FA.s} * p.x + ${FA.c} * p.y) + vec2(${FA.ou}, ${FA.ov})).a;
  vec4 b = texture(uNoiseH, vec2(${FB.c} * p.x - ${FB.s} * p.y, ${FB.s} * p.x + ${FB.c} * p.y) + vec2(${FB.ou}, ${FB.ov}));
  float h = 1. - ss_(14., 34., length(pw));
  return vec3(ss_(.5 - .12 * h, .62 - .12 * h, a), b.r + .2 * h, b.a);
}
`; // sea pass
export const KELP_GLSL = /* glsl */`
float kelpDens(vec2 pw0) {
  vec2 pw = pw0 - ${WORLD}. * floor((pw0 + ${HALFW}.) / ${WORLD}.), p = pw + uTerrOff;
  float a = texture(uNoiseH, vec2(${KD_.c} * p.x - ${KD_.s} * p.y, ${KD_.s} * p.x + ${KD_.c} * p.y) + vec2(${KD_.ou}, ${KD_.ov})).a;
  return ss_(.47, .6, a) * ss_(14., 36., length(pw)) /* sea pass */ * ss_(float(${PIT.r2}), float(${PIT.r2 + 18}), length(pw - vec2(${PIT.x}, ${PIT.z})));
}
`;

// picks the game's origin: an open, mesa-free stretch of sea floor far from land
export function chooseOrigin() {
  let best = 1e9, bx = 0, bz = 0;
  for (let i = 0; i < 4000; i++) {
    const x = (ihash(i, 1, 7) - 0.5) * 40000, z = (ihash(i, 2, 7) - 0.5) * 40000;
    OFF.x = x; OFF.z = z; samples(0, 0);
    const K = D[0], M = D[2];
    // want: K low (deep sea) but an island within a few km; no mesa right here but some nearby
    const score = Math.abs(K[0] - 0.5) * 3 + Math.abs(M[0] - 0.52) * 4 + Math.abs(D[1][0] - 0.45);
    if (score < best) { best = score; bx = x; bz = z; }
  }
  OFF.x = bx; OFF.z = bz;
  PIT.top = 0; for (let i = 0; i < 16; i++) PIT.top += terrain(PIT.x + PIT.r2 * cos(i * PI / 8), PIT.z + PIT.r2 * sin(i * PI / 8)) / 16;
  return OFF;
}

// ---------------------------------------------------------------- GPU side
export function makeNoiseTextures() {
  const f = new THREE.DataTexture(tile, TILE, TILE, THREE.RGBAFormat, THREE.FloatType);
  f.magFilter = f.minFilter = THREE.NearestFilter; f.wrapS = f.wrapT = THREE.RepeatWrapping; f.needsUpdate = true;
  const half = new Uint16Array(tile.length);
  for (let i = 0; i < tile.length; i++) half[i] = THREE.DataUtils.toHalfFloat(tile[i]);
  const h = new THREE.DataTexture(half, TILE, TILE, THREE.RGBAFormat, THREE.HalfFloatType);
  h.magFilter = h.minFilter = THREE.LinearFilter; h.wrapS = h.wrapT = THREE.RepeatWrapping; h.needsUpdate = true;
  return { exact: f, smooth: h };
}

const f = (x) => (Number.isInteger(x) ? x + '.' : String(x));
// terrainD(p) -> TerrainOut {h, grad (dh/dx, dh/dz), mesa, land}; EXACT picks the texelFetch path (vertex shaders)
export const TERRAIN_GLSL = /* glsl */`
uniform sampler2D uNoiseF;
uniform sampler2D uNoiseH;
uniform vec2 uTerrOff;
struct TerrainOut { float h; vec2 g; float mesa; float land; };
vec4 tileExact(vec2 uv) {
  vec2 x = uv * ${f(TILE)} - .5; vec2 i = floor(x); vec2 fr = x - i;
  ivec2 i0 = ivec2(i) & ${TILE - 1}; ivec2 i1 = (i0 + 1) & ${TILE - 1};
  vec4 a = texelFetch(uNoiseF, i0, 0), b = texelFetch(uNoiseF, ivec2(i1.x, i0.y), 0), c = texelFetch(uNoiseF, ivec2(i0.x, i1.y), 0), d = texelFetch(uNoiseF, i1, 0);
  return mix(mix(a, b, fr.x), mix(c, d, fr.x), fr.y);
}
#ifdef TERRAIN_EXACT
#define TILE_AT(uv) tileExact(uv)
#else
#define TILE_AT(uv) texture(uNoiseH, uv)
#endif
float dss_(float a, float b, float x) { x = (x - a) / (b - a); return (x <= 0. || x >= 1.) ? 0. : 6. * x * (1. - x) / (b - a); }
float ss_(float a, float b, float x) { x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }
// one sample: xyz = value, d/dx, d/dz ; w = second noise
vec4 tsample(vec2 p, vec2 cs, vec2 o) {
  vec4 t = TILE_AT(vec2(cs.x * p.x - cs.y * p.y, cs.y * p.x + cs.x * p.y) + o);
  return vec4(t.r, t.g * cs.x + t.b * cs.y, -t.g * cs.y + t.b * cs.x, t.a);
}
// the world is periodic (see the top of the file): wrapW brings a point into [-HALFW, HALFW)
vec2 wrapW(vec2 p) { return p - ${f(WORLD)} * floor((p + ${f(HALFW)}) / ${f(WORLD)}); }
vec2 shapeW(vec2 pw) { vec4 b = biomeW(pw); return vec2(dot(b, vec4(${RL.map(f).join(', ')})), dot(b, vec4(${LD.map(f).join(', ')}))); }
vec4 shapeGrad(vec2 pw) {
  vec2 a = shapeW(pw + vec2(${f(FD)}, 0.)), b = shapeW(pw - vec2(${f(FD)}, 0.)), c = shapeW(pw + vec2(0., ${f(FD)})), d = shapeW(pw - vec2(0., ${f(FD)}));
  return vec4(a.x - b.x, c.x - d.x, a.y - b.y, c.y - d.y) / ${f(2 * FD)};
}
TerrainOut terrainCore(vec2 pw, vec2 sh, vec4 ds) {
  vec2 p = pw + uTerrOff;
  vec4 K = tsample(p, vec2(${f(SM[0].c)}, ${f(SM[0].s)}), vec2(${f(SM[0].ou)}, ${f(SM[0].ov)}));
  vec4 A = tsample(p, vec2(${f(SM[1].c)}, ${f(SM[1].s)}), vec2(${f(SM[1].ou)}, ${f(SM[1].ov)}));
  vec4 M = tsample(p, vec2(${f(SM[2].c)}, ${f(SM[2].s)}), vec2(${f(SM[2].ou)}, ${f(SM[2].ov)}));
  vec4 C = tsample(p, vec2(${f(SM[3].c)}, ${f(SM[3].s)}), vec2(${f(SM[3].ou)}, ${f(SM[3].ov)}));
  vec4 E = tsample(p, vec2(${f(SM[4].c)}, ${f(SM[4].s)}), vec2(${f(SM[4].ou)}, ${f(SM[4].ov)}));
  float h = -46. + 24. * (A.x - .5) + 5. * (C.x - .5) + .45 * (E.x - .5);
  vec2 g = 24. * A.yz + 5. * C.yz + .45 * E.yz;
  float mv = M.x + .22 * (C.x - .5), mm = ss_(.6, .665, mv), dm = dss_(.6, .665, mv);
  float mh = 13. + 30. * A.w + 7. * (C.x - .5) + 1.3 * (E.x - .5);
  h += mm * mh;
  g += dm * (M.yz + .22 * C.yz) * mh + mm * (7. * C.yz + 1.3 * E.yz);
  float dk = ss_(15., 40., -h), dg = 1. + 15. * dss_(15., 40., -h); h -= 15. * dk; g *= dg;
  vec4 Q = tsample(p, vec2(${f(QS.c)}, ${f(QS.s)}), vec2(${f(QS.ou)}, ${f(QS.ov)}));
  float qr = length(pw), qw = ${f(QW)} * ss_(${f(QR0)}, ${f(QR1)}, qr), qq = Q.x - ${f(QB)};
  vec2 qd = ${f(QW)} * dss_(${f(QR0)}, ${f(QR1)}, qr) / max(qr, 1.) * pw;
  float kv = K.x + .1 * (A.x - .5) + qw * qq + sh.y, lm = ss_(.6, .72, kv), dl = dss_(.6, .72, kv);
  float hl = ss_(.7, .95, kv), dhl = dss_(.7, .95, kv);
  float hill = 95. * hl + 16. * (A.x - .5) * hl + 9. * (C.x - .5) * (.25 + hl);
  float lh = 3. + sh.x * hill + .6 * (E.x - .5);
  vec2 kg = K.yz + .1 * A.yz + qw * Q.yz + qd * qq + ds.zw;
  vec2 lg = sh.x * ((95. + 16. * (A.x - .5) + 9. * (C.x - .5)) * dhl * kg + 16. * hl * A.yz + 9. * (.25 + hl) * C.yz) + ds.xy * hill + .6 * E.yz;
  TerrainOut o;
  o.g = mix(g, lg, lm) + (lh - h) * dl * kg;
  o.h = mix(h, lh, lm);
  o.mesa = mm * (1. - lm); o.land = lm;
  return o;
}
// the pit near the start (PIT, cutPit above)
void pitCut(vec2 pw, inout TerrainOut o) {
  vec2 v = pw - vec2(${f(PIT.x)}, ${f(PIT.z)}); float d2 = dot(v, v);
  if (d2 >= ${f(PIT.r2 * PIT.r2)}) return;
  float d = sqrt(d2);
  o.h -= ${PIT.steps.map(([a, b, m]) => `${f(m)} * (1. - ss_(${f(a)}, ${f(b)}, d))`).join(' + ')};
  o.g += (${PIT.steps.map(([a, b, m]) => `${f(m)} * dss_(${f(a)}, ${f(b)}, d)`).join(' + ')}) / max(d, 1e-6) * v;
}
${SKI_TERRAIN_GLSL /* version: ski */}
// the terrain with a shape handed in (the terrain's own shaders work the shape out per vertex and pass it down)
TerrainOut terrainDS(vec2 pw0, vec2 sh, vec4 ds) {
  vec2 pw = wrapW(pw0), a = ${f(HALFW)} - abs(pw);
  TerrainOut o = terrainCore(pw, sh, ds);
  if (a.x >= ${f(SEAM)} && a.y >= ${f(SEAM)}) { pitCut(pw, o); skiCut(pw, o); return o; } ${'' /* version: ski */}
  // the seam: this side and the image from the other side, half and half at the edge
  vec2 t = clamp(a / ${f(SEAM)}, 0., 1.), w = .5 + .5 * t * t * (3. - 2. * t), dw = -sign(pw) * 3. * t * (1. - t) / ${f(SEAM)};
  vec2 q = pw - sign(pw) * ${f(WORLD)};
  TerrainOut ox = o, oz = o, oxz = o;
  if (a.x < ${f(SEAM)}) ox = terrainCore(vec2(q.x, pw.y), sh, ds);
  if (a.y < ${f(SEAM)}) oz = terrainCore(vec2(pw.x, q.y), sh, ds);
  if (a.x < ${f(SEAM)} && a.y < ${f(SEAM)}) oxz = terrainCore(q, sh, ds);
  float w00 = w.x * w.y, w10 = (1. - w.x) * w.y, w01 = w.x * (1. - w.y), w11 = (1. - w.x) * (1. - w.y);
  TerrainOut r;
  r.h = w00 * o.h + w10 * ox.h + w01 * oz.h + w11 * oxz.h;
  r.g = w00 * o.g + w10 * ox.g + w01 * oz.g + w11 * oxz.g
    + vec2(dw.x * (w.y * (o.h - ox.h) + (1. - w.y) * (oz.h - oxz.h)), dw.y * (w.x * (o.h - oz.h) + (1. - w.x) * (ox.h - oxz.h)));
  r.mesa = w00 * o.mesa + w10 * ox.mesa + w01 * oz.mesa + w11 * oxz.mesa;
  r.land = w00 * o.land + w10 * ox.land + w01 * oz.land + w11 * oxz.land;
  return r;
}
// anywhere else: the shape is worked out here (without its slopes: a slightly softer normal at a biome's border)
TerrainOut terrainD(vec2 pw) { return terrainDS(pw, shapeW(pw), vec4(0.)); }
`;

// ---------------------------------------------------------------- clipmap geometry
// Level 0 is a full grid of M x M cells; the others are the same grid with the middle cut out. Vertices carry
// integer grid coordinates; the vertex shader places, morphs and lifts them.
export function clipmapGeometry(M, hole) {
  const n = M + 1, pos = new Float32Array(n * n * 3), idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (i + n * j) * 3; pos[k] = i - M / 2; pos[k + 1] = 0; pos[k + 2] = j - M / 2; }
  const H = hole ? M / 4 - 2 : 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = i - M / 2, z = j - M / 2;
    if (hole && x >= -H && x < H && z >= -H && z < H) continue;
    const a = i + n * j, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(n * n < 65536 ? new THREE.BufferAttribute(new Uint16Array(idx), 1) : new THREE.BufferAttribute(new Uint32Array(idx), 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return g;
}
// vertex placement shared by the terrain materials: needs uniforms uLevel = (spacing, centre x, centre z, M/2)
export const CLIPMAP_VERT_GLSL = /* glsl */`
uniform vec4 uLevel;
vec2 clipXZ(vec3 gridPos) {
  vec2 ij = gridPos.xz;
  float edge = max(abs(ij.x), abs(ij.y));
  float k = clamp((edge - (uLevel.w - 16.)) / 10., 0., 1.);
  vec2 odd = fract(ij * .5) * 2.;
  return uLevel.yz + (ij - odd * k) * uLevel.x;
}
`;
