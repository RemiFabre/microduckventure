import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { terrain, O as TO } from '../terrain.js';
import { biome, BIOME_SHAPE, W } from './biome.js';
import { ihash, TAU, PI, floor, cos, sin, sqrt, min, max, hypot, atan2, abs, round } from '../../core/math.js';

const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;
// The world is periodic (W metres around in x and in z): everything placed here comes from hashes of cell numbers
// taken modulo W / cell, and from this noise, whose lattice wraps the same way (c must divide W).
const pn = (x, z, c, seed) => {
  const m = W / c - 1; x /= c; z /= c; const ix = floor(x), iz = floor(z); let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = ihash(ix & m, iz & m, seed), b = ihash((ix + 1) & m, iz & m, seed), c2 = ihash(ix & m, (iz + 1) & m, seed), d = ihash((ix + 1) & m, (iz + 1) & m, seed);
  return a + (b - a) * fx + (c2 - a + (a - b - c2 + d) * fx) * fz;
};
// kinds (the integer part of iB.y)
const K_LEAF = 0, K_PINE = 1, K_PALM = 2, K_HOUSE = 3, K_CHURCH = 4, K_MILL = 5, K_LIGHT = 6, K_JETTY = 7, K_BOAT = 8, K_FAR = 9, K_CACTUS = 10, K_ROCK = 11, K_ADOBE = 12, K_ICE = 13;
// a thing is stored as kind + 16 * variant + seed (seed in 0..1). Variants: 0 as built, 1 under snow, 2 desert
// (sun-baked walls, red rock, the far tree becomes a cactus), 3 a mountain chalet (wooden walls)
const V_SNOW = 1, V_DESERT = 2, V_CHALET = 3;
const HUB_Y = 17, HUB_Z = 4.4;     // the windmill's hub (model metres)

// ---------------------------------------------------------------- toy models
function builder() {
  const P = [], N = [], C = [], A = [];
  const tri = (a, b, c, ctr, col, sway = 0, special = 0, tint = 0) => {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (ctr) { const mx = (a[0] + b[0] + c[0]) / 3 - ctr[0], my = (a[1] + b[1] + c[1]) / 3 - ctr[1], mz = (a[2] + b[2] + c[2]) / 3 - ctr[2];
      if (nx * mx + ny * my + nz * mz < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; } }
    for (const p of [a, b, c]) { P.push(p[0], p[1], p[2]); N.push(nx, ny, nz); C.push(col[0], col[1], col[2]); A.push(sway, special, tint); }
  };
  const quad = (a, b, c, d, ctr, col, sw, sp, ti) => { tri(a, b, c, ctr, col, sw, sp, ti); tri(a, c, d, ctr, col, sw, sp, ti); };
  const box = (x, y, z, sx, sy, sz, col, ti = 0, sp = 0) => {   // x, z centre; y bottom
    const x0 = x - sx / 2, x1 = x + sx / 2, y1 = y + sy, z0 = z - sz / 2, z1 = z + sz / 2, c = [x, y + sy / 2, z];
    quad([x0, y, z0], [x1, y, z0], [x1, y1, z0], [x0, y1, z0], c, col, 0, sp, ti); quad([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], c, col, 0, sp, ti);
    quad([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], c, col, 0, sp, ti); quad([x1, y, z0], [x1, y, z1], [x1, y1, z1], [x1, y1, z0], c, col, 0, sp, ti);
    quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], c, col, 0, sp, ti);
  };
  // a tube from radius r0 at y0 to r1 at y1 (r1 = 0 makes a cone); n sides
  const tube = (x, z, y0, y1, r0, r1, n, col, ti = 0, sp = 0, cap = false) => {
    const c = [x, (y0 + y1) / 2, z];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
      const p0 = [x + cos(a0) * r0, y0, z + sin(a0) * r0], p1 = [x + cos(a1) * r0, y0, z + sin(a1) * r0];
      const q0 = [x + cos(a0) * r1, y1, z + sin(a0) * r1], q1 = [x + cos(a1) * r1, y1, z + sin(a1) * r1];
      if (r1 > 0) quad(p0, p1, q1, q0, c, col, 0, sp, ti); else tri(p0, p1, [x, y1, z], c, col, 0, sp, ti);
      if (cap && r1 > 0) tri(q0, q1, [x, y1, z], [x, y0, z], col, 0, sp, ti);
    }
  };
  // a gable roof over a w x d footprint, ridge along x
  const gable = (x, y, z, w, d, h, col, ti = 0) => {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, c = [x, y, z];
    quad([x0, y, z0], [x1, y, z0], [x1, y + h, z], [x0, y + h, z], c, col, 0, 0, ti); quad([x0, y, z1], [x1, y, z1], [x1, y + h, z], [x0, y + h, z], c, col, 0, 0, ti);
    tri([x0, y, z0], [x0, y, z1], [x0, y + h, z], c, col, 0, 0, 1); tri([x1, y, z0], [x1, y, z1], [x1, y + h, z], c, col, 0, 0, 1);
  };
  // a lumpy ball (an icosahedron pushed around): the crown of a tree
  const blob = (x, y, z, rx, ry, col, seed, ti = 0) => {
    const t = (1 + sqrt(5)) / 2, V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const W = V.map((v, i) => { const l = hypot(v[0], v[1], v[2]), j = 0.82 + 0.36 * ihash(i, seed, 5); return [x + v[0] / l * rx * j, y + v[1] / l * ry * j, z + v[2] / l * rx * j]; });
    for (const f of F) {
      const up = (W[f[0]][1] + W[f[1]][1] + W[f[2]][1]) / 3 - y, k = 0.72 + 0.4 * max(0, min(1, up / ry * 0.5 + 0.5)); // darker underneath
      tri(W[f[0]], W[f[1]], W[f[2]], [x, y, z], [col[0] * k, col[1] * k, col[2] * k], 0, 0, ti);
    }
  };
  const done = (swayTop = 0) => {
    const g = new THREE.BufferGeometry(), n = P.length / 3;
    if (swayTop) for (let i = 0; i < n; i++) { const h = max(0, min(1, P[i * 3 + 1] / swayTop)); A[i * 3] = h * h; }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(C), 3));
    g.setAttribute('aux', new THREE.BufferAttribute(new Float32Array(A), 3));
    return g;
  };
  return { tri, quad, box, tube, gable, blob, done };
}
const WOOD = [0.20, 0.13, 0.08], DARK = [0.05, 0.05, 0.06], STONE = [0.55, 0.53, 0.50], WHITE = [0.86, 0.85, 0.82], RED = [0.62, 0.09, 0.06];
const SHADE = [0.035, 0.085, 0.03];
function models() {
  const M = {};
  { // broadleaf: trunk, two lumps of crown, a dark patch of shade on the grass
    const b = builder(); b.tube(0, 0, 0, 6, 0.75, 0.5, 5, WOOD);
    b.blob(0, 9.5, 0, 5.4, 4.6, [0.07, 0.24, 0.05], 1, 3); b.blob(1.6, 13.2, -0.8, 3.7, 3.2, [0.10, 0.30, 0.06], 2, 3);
    b.tube(0, 0, 0.12, 0.12, 6.2, 0.01, 7, SHADE);
    M[K_LEAF] = b.done(16);
  }
  { // pine: three stacked cones
    const b = builder(); b.tube(0, 0, 0, 4, 0.6, 0.5, 5, WOOD);
    b.tube(0, 0, 3, 10, 4.3, 0, 6, [0.035, 0.15, 0.07], 3); b.tube(0, 0, 7.5, 14, 3.3, 0, 6, [0.045, 0.18, 0.08], 3); b.tube(0, 0, 12, 18.5, 2.2, 0, 6, [0.06, 0.21, 0.09], 3);
    b.tube(0, 0, 0.12, 0.12, 4.6, 0.01, 6, SHADE);
    M[K_PINE] = b.done(18);
  }
  { // palm: a leaning trunk and six drooping fronds
    const b = builder(); let px = 0, py = 0;
    for (let i = 0; i < 4; i++) { const nx = px + 0.5 + i * 0.25, ny = py + 3; const r0 = 0.5 - i * 0.07, r1 = r0 - 0.07;
      for (let s = 0; s < 4; s++) { const a0 = s / 4 * TAU, a1 = (s + 1) / 4 * TAU;
        b.quad([px + cos(a0) * r0, py, sin(a0) * r0], [px + cos(a1) * r0, py, sin(a1) * r0], [nx + cos(a1) * r1, ny, sin(a1) * r1], [nx + cos(a0) * r1, ny, sin(a0) * r1], [(px + nx) / 2, (py + ny) / 2, 0], [0.33, 0.25, 0.15]); }
      px = nx; py = ny; }
    for (let f = 0; f < 6; f++) { const a = f / 6 * TAU + 0.3, cx = cos(a), cz = sin(a), sx = -cz * 1.2, sz = cx * 1.2, col = f & 1 ? [0.10, 0.32, 0.07] : [0.13, 0.38, 0.08];
      const m = [px + cx * 3.2, py + 0.9, cz * 3.2], e = [px + cx * 6.3, py - 1.6, cz * 6.3], o = [px, py, 0];
      b.tri(o, [m[0] + sx, m[1], m[2] + sz], [m[0] - sx, m[1], m[2] - sz], [px, py - 3, 0], col, 0, 0, 3); b.tri([m[0] + sx, m[1], m[2] + sz], e, [m[0] - sx, m[1], m[2] - sz], [px, py - 3, 0], col, 0, 0, 3);
      b.tri(o, [m[0] - sx, m[1], m[2] - sz], [m[0] + sx, m[1], m[2] + sz], [px, py + 6, 0], [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], 0, 0, 3); b.tri([m[0] - sx, m[1], m[2] - sz], e, [m[0] + sx, m[1], m[2] + sz], [px, py + 6, 0], [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], 0, 0, 3); }
    M[K_PALM] = b.done(13);
  }
  { // the far tree: one 8-triangle crown; the vertex shader shapes and colours it per kind
    const b = builder(), c = [0, 9, 0], col = [0.075, 0.24, 0.055], top = [0, 16, 0], bot = [0, 2.5, 0], r = 5.6, y = 8;
    const ring = [[r, y, 0], [0, y, r], [-r, y, 0], [0, y, -r]];
    for (let i = 0; i < 4; i++) { b.tri(ring[i], ring[(i + 1) % 4], top, c, [col[0] * 1.15, col[1] * 1.15, col[2] * 1.15], 0, 0, 3); b.tri(ring[i], ring[(i + 1) % 4], bot, c, [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6], 0, 0, 3); }
    M[K_FAR] = b.done(0);
  }
  { // house: tinted walls, tinted roof, chimney, door, two windows; the front is +z
    const b = builder(); b.box(0, 0, 0, 10, 6, 7.6, WHITE, 1); b.gable(0, 6, 0, 11.2, 8.8, 4.2, [0.55, 0.16, 0.09], 2);
    b.box(3, 7, -1.2, 1.3, 4.2, 1.3, STONE);
    b.quad([-0.9, 0, 3.86], [0.9, 0, 3.86], [0.9, 3.2, 3.86], [-0.9, 3.2, 3.86], [0, 1, 0], [0.16, 0.09, 0.05]);
    for (const x of [-3.2, 3.2]) b.quad([x - 0.9, 2.2, 3.86], [x + 0.9, 2.2, 3.86], [x + 0.9, 4.2, 3.86], [x - 0.9, 4.2, 3.86], [0, 3, 0], [0.10, 0.16, 0.22], 0, 4);   // (special 4: lit at night)
    M[K_HOUSE] = b.done(0);
  }
  { // church: nave, roof, a tower with a spire and a golden ball
    const b = builder(); b.box(0, 0, 0, 10, 9, 20, WHITE, 0);
    const z0 = -10.6, z1 = 10.6, c = [0, 9, 0], col = [0.20, 0.22, 0.28];
    b.quad([-5.6, 9, z0], [-5.6, 9, z1], [0, 14.5, z1], [0, 14.5, z0], c, col); b.quad([5.6, 9, z0], [5.6, 9, z1], [0, 14.5, z1], [0, 14.5, z0], c, col);
    b.tri([-5.6, 9, z0], [5.6, 9, z0], [0, 14.5, z0], c, WHITE); b.tri([-5.6, 9, z1], [5.6, 9, z1], [0, 14.5, z1], c, WHITE);
    b.box(0, 0, 12.5, 6.4, 21, 6.4, WHITE); b.tube(0, 12.5, 21, 31, 4.6, 0, 4, col); b.box(0, 31, 12.5, 0.9, 0.9, 0.9, [1.1, 0.8, 0.2]);
    b.quad([-1.3, 0, 15.72], [1.3, 0, 15.72], [1.3, 4.2, 15.72], [-1.3, 4.2, 15.72], [0, 2, 12], [0.16, 0.09, 0.05]);
    M[K_CHURCH] = b.done(0);
  }
  { // windmill: a white tower, a dark cap, four sails that turn (special = 2)
    const b = builder(); b.tube(0, 0, 0, 16, 4.6, 3.1, 8, WHITE); b.tube(0, 0, 16, 20.5, 3.6, 0, 8, [0.24, 0.16, 0.12]);
    b.quad([-1, 0, 4.5], [1, 0, 4.5], [1, 3.4, 4.2], [-1, 3.4, 4.2], [0, 2, 0], [0.16, 0.09, 0.05]);
    for (let k = 0; k < 4; k++) { const a = k / 4 * TAU, cx = cos(a), cy = sin(a), sx = -cy, sy = cx, L = 12.5, w = 1.5, z = HUB_Z;
      const p = (u, v) => [cx * u + sx * v, HUB_Y + cy * u + sy * v, z];
      b.quad(p(1.2, 0), p(L, 0), p(L, w), p(1.2, w), null, [0.80, 0.74, 0.62], 0, 2); b.quad(p(1.2, w), p(L, w), p(L, 0), p(1.2, 0), null, [0.60, 0.56, 0.48], 0, 2); }
    M[K_MILL] = b.done(0);
  }
  { // lighthouse: red and white bands, a gallery, a lamp that shines (special = 3), a red cap
    const b = builder(), r = (y) => 4.4 - y * 0.055;
    for (let i = 0; i < 4; i++) b.tube(0, 0, i * 7.5, (i + 1) * 7.5, r(i * 7.5), r((i + 1) * 7.5), 8, i & 1 ? WHITE : RED);
    b.tube(0, 0, 30, 30.8, 4, 4, 8, DARK, 0, 0, true); b.tube(0, 0, 30.8, 34.6, 2.1, 2.1, 6, [1, 0.92, 0.6], 0, 3); b.tube(0, 0, 34.6, 37.6, 3, 0, 8, RED);
    b.box(6.5, 0, 0, 7, 4.5, 6, WHITE); b.gable(6.5, 4.5, 0, 7.6, 6.8, 2.8, [0.55, 0.16, 0.09]);
    M[K_LIGHT] = b.done(0);
  }
  { // jetty: a plank deck on posts, running out along +z from the shore
    const b = builder(), col = [0.36, 0.27, 0.17]; b.box(0, 1.1, 21, 4.4, 0.5, 46, col);
    for (const z of [2, 14, 26, 38, 43]) for (const x of [-1.9, 1.9]) b.box(x, -3.5, z, 0.6, 5.4, 0.6, WOOD);
    M[K_JETTY] = b.done(0);
  }
  { // boat: a little hull, a mast and a sail (tinted); the bow is +z
    const b = builder(), c = [0, 0.4, 0], hull = [0.75, 0.73, 0.68], kx = 1.7, bow = [0, 1.3, 5.2], kl = [0, -0.7, 0];
    const a0 = [-kx, 1.2, -3.6], a1 = [kx, 1.2, -3.6], m0 = [-kx * 1.15, 1.25, 0.6], m1 = [kx * 1.15, 1.25, 0.6], st = [0, -0.5, -3.4];
    b.quad(a0, m0, kl, st, c, hull, 0, 0, 4); b.quad(a1, m1, kl, st, c, hull, 0, 0, 4); b.tri(m0, bow, kl, c, hull, 0, 0, 4); b.tri(m1, bow, kl, c, hull, 0, 0, 4); b.tri(a0, a1, st, c, hull, 0, 0, 4);
    b.quad(a0, a1, m1, m0, [0, -3, 0], [0.30, 0.22, 0.14]); b.tri(m0, m1, bow, [0, -3, 0], [0.30, 0.22, 0.14]);
    b.box(0, 1.2, 0.9, 0.24, 9, 0.24, WOOD);
    b.tri([0.05, 2.6, 0.7], [0.05, 9.8, 0.7], [0.05, 2.6, -3.9], [-9, 5, 0], WHITE, 0, 0, 5); b.tri([-0.05, 2.6, 0.7], [-0.05, 9.8, 0.7], [-0.05, 2.6, -3.9], [9, 5, 0], WHITE, 0, 0, 5);
    b.tri([0.05, 3, 1.2], [0.05, 9, 1.2], [0.05, 3, 4.2], [-9, 5, 0], WHITE, 0, 0, 5); b.tri([-0.05, 3, 1.2], [-0.05, 9, 1.2], [-0.05, 3, 4.2], [9, 5, 0], WHITE, 0, 0, 5);
    M[K_BOAT] = b.done(0);
  }
  { // cactus: a ribbed column with a round top and two arms; a patch of shade on the sand
    const b = builder(), g = [0.10, 0.27, 0.10], g2 = [0.13, 0.32, 0.12];
    b.tube(0, 0, 0, 7.6, 0.72, 0.66, 6, g, 3); b.tube(0, 0, 7.6, 8.5, 0.66, 0, 6, g2, 3);
    b.box(1.25, 3.4, 0, 1.6, 0.8, 0.8, g, 3); b.tube(1.9, 0, 3.6, 6.2, 0.44, 0.4, 5, g2, 3); b.tube(1.9, 0, 6.2, 6.8, 0.4, 0, 5, g2, 3);
    b.box(-1.15, 4.6, 0, 1.4, 0.7, 0.7, g, 3); b.tube(-1.7, 0, 4.8, 7.0, 0.38, 0.34, 5, g2, 3); b.tube(-1.7, 0, 7.0, 7.5, 0.34, 0, 5, g2, 3);
    b.tube(0, 0, 0.12, 0.12, 2.6, 0.01, 6, [0.30, 0.19, 0.10]);
    M[K_CACTUS] = b.done(0);
  }
  { // rock: one lumpy boulder, half in the ground
    const b = builder(); b.blob(0, 0.9, 0, 2.6, 2.1, [0.30, 0.29, 0.28], 7, 0);
    M[K_ROCK] = b.done(0);
  }
  { // adobe house: a flat-roofed block with a parapet, a smaller upper room, beam ends, a door and two windows
    const b = builder(), beam = [0.20, 0.12, 0.07];
    b.box(0, 0, 0, 10, 5.2, 8, WHITE, 1); b.box(0, 5.2, 0, 10.5, 0.7, 8.5, WHITE, 1);
    b.box(-2.2, 5.9, -1, 5, 3.4, 5, WHITE, 1); b.box(-2.2, 9.3, -1, 5.4, 0.5, 5.4, WHITE, 1);
    for (const x of [-3.6, -1.2, 1.2, 3.6]) b.box(x, 4.3, 4.15, 0.36, 0.36, 0.7, beam);
    b.quad([-0.9, 0, 4.02], [0.9, 0, 4.02], [0.9, 3.1, 4.02], [-0.9, 3.1, 4.02], [0, 1, 0], [0.12, 0.20, 0.30]);
    for (const x of [-3.3, 3.3]) b.quad([x - 0.7, 2.1, 4.02], [x + 0.7, 2.1, 4.02], [x + 0.7, 3.6, 4.02], [x - 0.7, 3.6, 4.02], [0, 3, 0], [0.07, 0.07, 0.09], 0, 4);
    M[K_ADOBE] = b.done(0);
  }
  { // iceberg: two pale lumps, most of them under the water line
    const b = builder(); b.blob(0, 0.5, 0, 9, 6.5, [0.74, 0.88, 1.0], 11, 0); b.blob(4.5, 2.2, 2.5, 5, 6.2, [0.82, 0.93, 1.02], 12, 0);
    M[K_ICE] = b.done(0);
  }
  return M;
}

// ---------------------------------------------------------------- shaders
const V_PROP = /* glsl */`
${GLSL_COMMON}
in vec3 aCol; in vec3 aux;      // aux: sway weight, special (2 mill sail, 3 lamp, 4 a window: lit at night), tint zone
in vec4 iA;                     // position, scale
in vec4 iB;                     // yaw, kind + seed, time of the stomp, its strength (+ flat, - hop height)
uniform float uPropFar;
out vec3 vWp; out vec3 vN; out vec3 vCol; out float vEm;
vec3 pal(float s, vec3 a, vec3 b, vec3 c, vec3 d) { return s < .25 ? a : s < .5 ? b : s < .75 ? c : d; }
void main() {
  float kv = floor(iB.y + .001), seed = fract(iB.y), s2 = fract(seed * 7.13 + .31), var = floor(kv / 16.), kind = kv - var * 16.;
  vec3 p = position, n = normal, col = aCol; vEm = 0.;
  // ---- colours that vary from one to the next
  if (aux.z > .5 && aux.z < 1.5) col *= var > 2.5 ? pal(seed, vec3(.44, .27, .15), vec3(.33, .19, .11), vec3(.52, .34, .20), vec3(.30, .18, .10))
    : var > 1.5 ? pal(seed, vec3(.98, .78, .52), vec3(.90, .62, .40), vec3(1.02, .90, .70), vec3(.80, .50, .34))
    : pal(seed, vec3(1., .96, .86), vec3(1.02, .88, .62), vec3(.98, .74, .66), vec3(.72, .86, 1.));
  else if (aux.z < 2.5 && aux.z > 1.5) col = pal(s2, vec3(.55, .15, .08), vec3(.42, .10, .07), vec3(.20, .24, .32), vec3(.62, .36, .10));
  else if (aux.z > 2.5 && aux.z < 3.5) col *= mix(vec3(.72, .85, .8), vec3(1.35, 1.2, .7), seed) * (.85 + .3 * s2);
  else if (aux.z > 3.5 && aux.z < 4.5) col *= pal(s2, vec3(1.), vec3(.95, .35, .25), vec3(.35, .55, .9), vec3(1., .85, .4));
  else if (aux.z > 4.5) col *= pal(seed, vec3(1.), vec3(1., .25, .18), vec3(1., .82, .3), vec3(1.));
  if (kind > 8.5 && kind < 9.5) {   // the far tree takes the outline of its kind: broadleaf, pine, palm, or a cactus
    if (var > 1.5) { p.xz *= .16; p.y = (p.y - 2.5) * .62; col = vec3(.10, .27, .10) * (p.y > 4. ? 1.2 : .8); }
    else if (seed > .8) { p.xz *= .75; p.y = p.y * .5 + 7.; col *= vec3(1.2, 1.3, 1.); }
    else if (seed > .5) { p.xz *= .68; p.y *= 1.12; col *= vec3(.55, .75, 1.1); }
    else { p.xz *= 1.12; p.y = 2.5 + (p.y - 2.5) * .74; }
    col *= .85 + .4 * s2;
  }
  // desert: walls bake to sand colours, boulders are red rock; snow country: white on whatever faces the sky
  if (var > 1.5 && var < 2.5) { if (kind > 10.5 && kind < 11.5) col *= vec3(1.75, .78, .42) * (.8 + .4 * s2); else if (kind > 2.5 && kind < 7.5) col *= vec3(1., .86, .64); }
  if (var > .5 && var < 1.5 && (kind < 7.5 || kind > 8.5)) col = mix(col, vec3(.78, .84, .95), ss(.2, .55, normal.y) * .94);
  if (aux.y > 1.5 && aux.y < 2.5) {      // windmill sails turn around the hub
    float a = uTime * 1.1 + seed * 6.3, c = cos(a), s = sin(a);
    vec2 q = p.xy - vec2(0., ${HUB_Y}.); p.xy = vec2(0., ${HUB_Y}.) + vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y);
  }
  if (aux.y > 3.5) {   // a window: most of them lit in the evening, warm (each one comes on at its own moment)
    float wk = fract(seed * 17.31 + step(0., position.x) * .37), on = ss(wk * .5, wk * .5 + .12, uNk.w) * step(.22, fract(wk * 7.7));
    col = mix(col, vec3(1., .62, .26), on); vEm = 2.4 * on;
  } else if (aux.y > 2.5) vEm = 6. + 22. * pow(.5 + .5 * sin(uTime * 2.1 + seed * 20.), 8.);
  // ---- the stomp: pancake and spring back, or a hop
  float t = uTime - iB.z, sy = 1., sxz = 1., lift = 0., lean = 0.;
  if (t > 0. && iB.w > 0.) {
    float hold = 3.2 + 3. * seed, s = t < hold ? 1. + .14 * exp(-t * 5.) * sin(t * 40.) : exp(-(t - hold) * 3.2) * cos((t - hold) * 11.);
    sy = 1. - .9 * s; sxz = 1. + .55 * s;
  } else if (t > 0. && iB.w < 0.) {
    float h = -iB.w, T = .42 + .16 * sqrt(h) + .2 * seed, u = t / T;
    if (u < 1.) { lift = h * 4. * u * (1. - u); lean = sin(u * 6.283) * .22 * (seed - .5); sy = 1. + .12 * sin(u * 3.14159); sxz = 1. - .05 * sin(u * 3.14159); }
    else { float e = exp(-(t - T) * 7.) * cos((t - T) * 21.); sy = 1. - .28 * e; sxz = 1. + .14 * e; }
  }
  sy = max(sy, .06);
  p.xz *= sxz; p.y *= sy; n = normalize(vec3(n.x / sxz, n.y / sy, n.z / sxz));
  // ---- wind in the trees, boats rocking
  float ph = uTime * 1.6 + iA.x * .07 + iA.z * .05 + seed * 6.;
  p.x += aux.x * (sin(ph) * .5 + sin(ph * 2.3) * .2) * sy; p.z += aux.x * cos(ph * .8) * .3 * sy;
  if (kind > 12.5) lift += sin(uTime * .6 + seed * 17.) * .5;
  if (kind > 7.5 && kind < 8.5) { float rk = sin(uTime * 1.3 + seed * 30.) * .09; p.xy = vec2(p.x + p.y * rk, p.y - p.x * rk); lift += sin(uTime * 1.1 + seed * 17.) * .22; }
  p.x += p.y * lean;
  float c = cos(iB.x), s = sin(iB.x);
  float d = distance(iA.xyz, uCam), far = uPropFar * (.7 + .3 * uDet);
  if (vEm > 0. && aux.y > 3.5) { vec3 wc = vec3(sign(p.x) * 3.25, 3., p.z); p = wc + (p - wc) * clamp(d * .0012, 1., 5.); }   // (a lit window far away never shrinks under a few pixels: villages read from the air)
  float sc = iA.w * ss(far, far * .86, d);
  vec3 w = iA.xyz + vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) * sc; w.y += lift;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
  vWp = w; vN = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z); vCol = col;
}`;
const F_PROP = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec3 vCol; in float vEm;
void main() {
  vec3 n = normalize(vN);
  float ndl = sat(dot(n, uSun));
  // the duck's soft shadow, as on the ground
  vec2 dd = vWp.xz - uDuck.xz; float hab = max(uDuck.y - vWp.y, 0.);
  float sh = exp(-dot(dd, dd) / (uDuck.w * uDuck.w * (1. + hab * .5))) * ss(7., 0., hab) * .6;
  vec3 c = vCol * (sunE(vWp.y) * ndl * (1. - sh) * .62 + amb(vWp, n, 1.) * (1. - sh * .5)) + vCol * vEm;
  fragColor = fin(applyMedium(c, vWp));
}`;
// the lighthouses' beams at night: two cones of light from the lamp, turning slowly (one instance per lighthouse,
// read from the lighthouses' own list). Added light, soft as light in the air (F_BEAM).
const BEAM_L = 560, BEAM_R0 = 1.1, BEAM_R1 = 24;
const V_BEAM = /* glsl */`
${GLSL_COMMON}
in vec4 iA; in vec4 iB;
out vec3 vWp; flat out vec3 vA; flat out vec3 vD; flat out float vS;
void main() {
  float seed = fract(iB.y + .001), u = abs(position.x), a = uTime * .5 + seed * 6.2832 + (position.x < 0. ? 3.14159 : 0.);
  vec3 d = normalize(vec3(cos(a), -.012, sin(a))), e1 = normalize(vec3(0., 1., 0.) - d * d.y), e2 = cross(d, e1);
  float r = mix(${BEAM_R0.toFixed(1)}, ${BEAM_R1.toFixed(1)}, u) * iA.w * 1.6;   // (the cone is drawn wider than the light: its edge fades to nothing inside it)
  vec3 lamp = iA.xyz + vec3(0., 32.7 * iA.w, 0.);
  vWp = lamp + d * (u * ${BEAM_L.toFixed(1)} * iA.w) + (e1 * position.y + e2 * position.z) * r;
  vA = lamp; vD = d; vS = iA.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(vWp), 1.);
}`;
// light in the air, not a surface: for the ray through this pixel, how close it passes to the beam's axis, against the
// beam's width there (a soft round profile), how far along the beam that is (it fades out, and near the lamp too),
// and how long the ray runs inside it (looking along the beam is brighter, within limits).
const F_BEAM = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; flat in vec3 vA; flat in vec3 vD; flat in float vS;
void main() {
  vec3 rd = normalize(vWp - uCam), w0 = uCam - vA;
  if (dot(vWp - vA - vD * dot(vWp - vA, vD), rd) < 0.) discard;   // (the cone's far side only, from outside or inside: each pixel counts once)
  float b = dot(rd, vD), dd = dot(rd, w0), e = dot(vD, w0), den = max(1. - b * b, 1e-4);
  float t = max((b * e - dd) / den, 0.), L = ${BEAM_L.toFixed(1)} * vS, sa = clamp((e - b * dd) / den, 0., L);
  vec3 q = uCam + rd * t - (vA + vD * sa);
  float r = mix(${BEAM_R0.toFixed(1)}, ${BEAM_R1.toFixed(1)}, sa / L) * vS, h = length(q) / r, k = sa / L;
  float dist = length(vA + vD * sa - uCam);
  float I = exp(-h * h * 2.4) * pow(1. - k, 1.5) * ss(2., 40. * vS, sa) * min(1. / sqrt(den), 3.) * (2.5 / (2.5 + r * .08));
  I *= uNk.w * .16 * exp(-dist / 5000.) * ss(1., 8., dist);
  fragColor = vec4(vec3(1., .9, .68) * I, 0.);
}`;
function beamGeometry() {
  const P = [], I = [], SIDES = 10;
  for (const sg of [1, -1]) {
    const b = P.length / 3;
    for (let j = 0; j < 2; j++) for (let i = 0; i < SIDES; i++) { const t = i / SIDES * TAU; P.push(sg * (j ? 1 : 0.0001), cos(t), sin(t)); }
    for (let i = 0; i < SIDES; i++) { const i1 = (i + 1) % SIDES; I.push(b + i, b + i1, b + SIDES + i, b + i1, b + SIDES + i1, b + SIDES + i); }
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
  return g;
}

// dust, flying bits and the ground ring of a stomp: everything moves from its birth data
const V_FX = /* glsl */`
${GLSL_COMMON}
in vec4 pA;      // birth position, birth time
in vec4 pB;      // velocity, kind (0 dust, 1 bit, 2 ground ring)
in vec4 pC;      // size, seed, colour, life
out vec2 vUv; out vec3 vWp; flat out vec4 vK;
void main() {
  float age = uTime - pA.w, life = pC.w;
  if (age < 0. || age > life) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float u = age / life, kind = pB.w, size = pC.x, a = 1.; vec3 w; vec2 q = position.xy;
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  if (kind < .5) {
    vec3 c = pA.xyz + pB.xyz * (1. - exp(-age * 1.7)) / 1.7 + vec3(0., size * .35 * age, 0.);
    w = c + (R * q.x + U * q.y) * size * (.45 + 1.7 * sqrt(u)); a = pow(1. - u, 1.4) * .62 * ss(0., .06, u);
  } else if (kind < 1.5) {
    vec3 c = pA.xyz + pB.xyz * age - vec3(0., 19. * age * age, 0.);
    float sp = pC.y * 40. + age * (5. + pC.y * 9.), cs = cos(sp), sn = sin(sp);
    q = vec2(cs * q.x - sn * q.y, sn * q.x + cs * q.y); q.x *= .35 + .65 * abs(cos(age * 7. + pC.y * 9.));
    w = c + (R * q.x + U * q.y) * size; a = ss(1., .8, u);
  } else {
    float r = size * (.5 + 2.6 * (1. - exp(-age * 3.2)));
    w = pA.xyz + vec3(q.x, 0., q.y) * r; a = pow(1. - u, 1.8) * .55;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
  vUv = position.xy; vWp = w; vK = vec4(kind, pC.y, pC.z, a);
}`;
const F_FX = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; in vec3 vWp; flat in vec4 vK;
vec3 tone(float i) {
  return i < .5 ? vec3(.74, .66, .48) : i < 1.5 ? vec3(.16, .42, .08) : i < 2.5 ? vec3(.06, .22, .06) : i < 3.5 ? vec3(.58, .17, .09)
       : i < 4.5 ? vec3(.92, .90, .85) : i < 5.5 ? vec3(1., .78, .15) : i < 6.5 ? vec3(.30, .55, .95) : vec3(.98, .40, .62);
}
void main() {
  float r = length(vUv), a = vK.w; vec3 c = tone(vK.z);
  if (vK.x < .5) {
    float n = texture(uDetailTex, vUv * .3 + vK.y * 7.).a;
    a *= ss(1., .2, r + (n - .5) * .8); c *= 2.6 * (.75 + .5 * n);
  } else if (vK.x < 1.5) { c *= 3.2 * (.7 + .3 * vUv.y); }
  else { a *= ss(1., .86, r) * ss(.55, .8, r); c = vec3(.80, .74, .58) * 2.6; }
  if (a < .004) discard;
  c = applyMedium(c, vWp);
  fragColor = vec4(min(c, vec3(40.)) * a, a);
}`;

// ---------------------------------------------------------------- the module
export function createLand({ Q, scene }) {
  const group = new THREE.Group(); scene.add(group);
  const tier = Q ? Q.tier : 0;
  const M = models();
  // ---- woods: NS x NS slots of side S, PER trees each
  const NS = [128, 64, 64][tier], S = 64, BT = NS * S, PER = 8, NSLOT = NS * NS, MS = W / S - 1;
  const FAR_R = [2900, 1960, 1440][tier];   // trees are drawn out to here (under half the wrapping square)
  const HI_R = [520, 420, 320][tier], CAP_HI = [520, 300, 160][tier], CAP_FAR = [11000, 5600, 2600][tier];
  // ---- villages: NV x NV cells of side CV, PERV things each
  const NV = [16, 16, 8][tier], CV = 512, BV = NV * CV, PERV = 40, NCELL = NV * NV, MV = W / CV - 1;
  const CAPS = { [K_HOUSE]: [1400, 800, 400][tier], [K_CHURCH]: 48, [K_MILL]: 48, [K_LIGHT]: 48, [K_JETTY]: 48, [K_BOAT]: 220, [K_ICE]: [260, 160, 90][tier] };
  CAPS[K_ADOBE] = CAPS[K_HOUSE]; const CAP_ROCK = [2600, 1400, 700][tier];

  // slot stores: 8 floats per thing = x, y, z, scale, yaw, kind + seed, stomp time, stomp strength
  const tData = new Float32Array(NSLOT * PER * 8), tN = new Uint8Array(NSLOT), tCell = new Int32Array(NSLOT * 2).fill(1 << 30), tPos = new Float32Array(NSLOT * 2);
  const vData = new Float32Array(NCELL * PERV * 8), vN = new Uint8Array(NCELL), vCell = new Int32Array(NCELL * 2).fill(1 << 30), vPos = new Float32Array(NCELL * 3);

  const propMat = (far) => worldMaterial({ vert: V_PROP, frag: F_PROP, uniforms: { uPropFar: { value: far } } });
  const matT = propMat(FAR_R), matV = propMat(BV * 0.48), matB = propMat(BV * 0.48); matB.side = THREE.DoubleSide;
  function list(kind, cap, mat) {
    const arr = new Float32Array(cap * 8), ib = new THREE.InstancedInterleavedBuffer(arr, 8, 1); ib.setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry(), src = M[kind];
    for (const k of ['position', 'normal', 'aCol', 'aux']) g.setAttribute(k, src.getAttribute(k));
    g.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 4, 4));
    g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; group.add(mesh);
    return { arr, ib, g, mesh, cap, n: 0, tris: src.getAttribute('position').count / 3 };
  }
  const L = {};
  L[K_LEAF] = list(K_LEAF, CAP_HI, matT); L[K_PINE] = list(K_PINE, CAP_HI, matT); L[K_PALM] = list(K_PALM, CAP_HI >> 1, matB); L[K_FAR] = list(K_FAR, CAP_FAR, matT);
  L[K_CACTUS] = list(K_CACTUS, CAP_HI, matT); L[K_ROCK] = list(K_ROCK, CAP_ROCK, matT);
  for (const k of [K_HOUSE, K_CHURCH, K_MILL, K_LIGHT, K_JETTY, K_ADOBE, K_ICE]) L[k] = list(k, CAPS[k], matV);
  const TREE_L = [K_LEAF, K_PINE, K_PALM, K_FAR, K_CACTUS, K_ROCK], VILL_L = [K_HOUSE, K_CHURCH, K_MILL, K_LIGHT, K_JETTY, K_BOAT, K_ADOBE, K_ICE];
  L[K_BOAT] = list(K_BOAT, CAPS[K_BOAT], matB);
  // the lighthouses' beams: the same instance data as the lighthouses, drawn only at night
  const beamG = beamGeometry(), lightL = L[K_LIGHT];
  beamG.setAttribute('iA', new THREE.InterleavedBufferAttribute(lightL.ib, 4, 0)); beamG.setAttribute('iB', new THREE.InterleavedBufferAttribute(lightL.ib, 4, 4));
  beamG.instanceCount = 0; beamG.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const beams = new THREE.Mesh(beamG, worldMaterial({ vert: V_BEAM, frag: F_BEAM, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  beams.frustumCulled = false; beams.renderOrder = 23; beams.visible = false; group.add(beams);
  const push = (l, src, o) => { if (l.n >= l.cap) return false; const a = l.arr, k = l.n++ * 8; for (let j = 0; j < 8; j++) a[k + j] = src[o + j]; return true; };
  const flush = (l) => { l.g.instanceCount = l.n; l.mesh.visible = l.n > 0; l.ib.clearUpdateRanges(); l.ib.addUpdateRange(0, max(l.n, 1) * 8); l.ib.needsUpdate = true; };

  // a small random stream per slot (no allocation)
  let rs = 1;
  const R = () => { rs = (rs + 0x6D2B79F5) | 0; let t = Math.imul(rs ^ (rs >>> 15), 1 | rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const seedR = (a, b, c) => { rs = (ihash(a, b, c) * 4294967296) | 0; };

  // ---- where villages are: the same answer for a cell every time (trees keep clear of them)
  const vc = { ok: false, x: 0, z: 0, h: 0, r: 0 };
  function villageCentre(cx, cz) {
    vc.ok = false;
    const wx = cx & MV, wz = cz & MV;
    if (ihash(wx, wz, 77) > 0.62) return vc;
    for (let k = 0; k < 5; k++) {
      const x = (cx + 0.2 + 0.6 * ihash(wx, wz, 100 + k)) * CV, z = (cz + 0.2 + 0.6 * ihash(wx, wz, 200 + k)) * CV, h = terrain(x, z);
      if (TO[4] > 0.9 && h > 5 && h < 110 && hypot(TO[1], TO[2]) < 0.22) { vc.ok = true; vc.x = x; vc.z = z; vc.h = h; vc.r = 70 + 60 * ihash(wx, wz, 78); return vc; }
    }
    return vc;
  }
  const put = (data, o, x, y, z, sc, yaw, kind, seed) => { data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = sc; data[o + 4] = yaw; data[o + 5] = kind + min(seed, 0.999); data[o + 6] = -1e4; data[o + 7] = 0; };

  function growTrees(i, gx, gz) {    // slot i now holds the world cell (gx, gz)
    const wx = gx & MS, wz = gz & MS;
    const x0 = (gx + 0.15 + 0.7 * ihash(wx, wz, 91)) * S, z0 = (gz + 0.15 + 0.7 * ihash(wz, wx, 92)) * S; tPos[i * 2] = x0; tPos[i * 2 + 1] = z0;
    let n = 0; const h0 = terrain(x0, z0);
    if (TO[4] > 0.35 && h0 > -3) {
      seedR(wx, wz, 5);
      const bw = biome(x0, z0), bM = bw[1], bS = bw[2], bD = bw[3];
      const wood = pn(x0, z0, 256, 9) * 0.75 + pn(x0, z0, 64, 2) * 0.25;
      // the tropics and the mountains have woods and clearings; snow country and desert are thin everywhere
      const thin = bS + bD, lush = floor(max(0, min(1, (wood - 0.30 + 0.12 * bM) * 3.2)) * PER + R() * 1.2);
      const want = R() < thin ? floor(R() * 2.6 + bS * 1.2 * max(0, min(1, (wood - 0.2) * 4))) : lush;
      const v = villageCentre(floor(x0 / CV), floor(z0 / CV)), vx = v.x, vz = v.z, vr = v.ok ? v.r + 22 : 0;
      for (let k = 0; k < want && n < PER; k++) {
        const a = R() * TAU, rr_ = sqrt(R()) * 42, x = x0 + cos(a) * rr_, z = z0 + sin(a) * rr_, h = terrain(x, z), sl = hypot(TO[1], TO[2]);
        const r1 = R(), r2 = R(), r3 = R(), r4 = R();
        if (h < 1.3 || sl > 0.75 || TO[4] < 0.5) continue;
        if (vr && hypot(x - vx, z - vz) < vr) continue;
        let kind = -1, vt = 0, sc = 0.75 + 0.6 * r2;
        if (r4 < bM) {            // mountain: firs up to the tree line, boulders above it, snow on them high up
          const line = BIOME_SHAPE.snowLine - 30 + r1 * 30;
          if (h > line) { if (r2 < 0.4) { kind = K_ROCK; sc = 0.7 + 2.4 * r1 * r1; } }
          else kind = r2 < 0.1 ? K_ROCK : (h < 30 && r1 < 0.45) ? K_LEAF : K_PINE;
          if (h > BIOME_SHAPE.snowLine - 50 + r3 * 40) vt = V_SNOW;
        } else if (r4 < bM + bS) { // snow country: snowy firs and boulders
          kind = r1 < 0.72 ? K_PINE : K_ROCK; vt = V_SNOW; if (kind === K_ROCK) sc = 0.7 + 2 * r2 * r2;
        } else if (r4 < bM + bS + bD) { // desert: palms by the water, cactus and red boulders inland
          if (h < 6) kind = r1 < 0.6 ? K_PALM : -1;
          else { kind = r1 < 0.55 ? K_CACTUS : K_ROCK; vt = V_DESERT; sc = kind === K_ROCK ? 0.8 + 3.2 * r2 * r2 : 0.7 + 0.9 * r2; }
        } else kind = h < 5.5 ? (r1 < 0.6 ? K_PALM : -1) : (h > 46 + r1 * 30 || pn(x, z, 512, 5) > 0.68) ? K_PINE : K_LEAF;
        if (kind < 0) continue;
        put(tData, (i * PER + n) * 8, x, h - 0.25, z, sc, a, kind + 16 * vt, r3); n++;
      }
    }
    tN[i] = n;
  }

  function growVillage(i, cx, cz) {
    let n = 0; const base = i * PERV * 8;
    const add = (x, y, z, sc, yaw, kind, seed) => { if (n < PERV) { put(vData, base + n * 8, x, y, z, sc, yaw, kind, seed); n++; } };
    const v = villageCentre(cx, cz); vPos[i * 3] = (cx + 0.5) * CV; vPos[i * 3 + 1] = (cz + 0.5) * CV; vPos[i * 3 + 2] = 0;
    seedR(cx & MV, cz & MV, 31);
    // the country this cell lies in decides how its things look
    const bw = biome((cx + 0.5) * CV, (cz + 0.5) * CV), bi = bw[1] > 0.5 ? 1 : bw[2] > 0.5 ? 2 : bw[3] > 0.5 ? 3 : 0;
    const vt = bi === 2 ? 16 * V_SNOW : bi === 3 ? 16 * V_DESERT : 0;
    if (v.ok) {
      const X = v.x, Z = v.z, th = R() * TAU, big = v.r > 100;
      vPos[i * 3] = X; vPos[i * 3 + 1] = Z; vPos[i * 3 + 2] = 1;
      add(X, v.h - 0.3, Z, 1, th + PI / 2, K_CHURCH + vt, R());
      // houses along two crossing streets, facing them, and a few strays
      const want = floor(10 + R() * 8 + (big ? 8 : 0));
      for (let k = 0, tries = 0; k < want && tries < 80; tries++) {
        const street = R() < 0.62 ? 0 : 1, a = th + street * (PI / 2 + (R() - 0.5) * 0.4), side = R() < 0.5 ? -1 : 1;
        const along = (22 + R() * (v.r - 10)) * (R() < 0.5 ? -1 : 1), off = side * (11 + R() * 4);
        const x = X + cos(a) * along - sin(a) * off, z = Z + sin(a) * along + cos(a) * off, h = terrain(x, z), s1 = R(), s2 = R();
        if (h < 2.5 || hypot(TO[1], TO[2]) > 0.42 || TO[4] < 0.6) continue;
        let clash = false;
        for (let m = 0; m < n; m++) { const o = base + m * 8; if (hypot(vData[o] - x, vData[o + 2] - z) < 14) { clash = true; break; } }
        if (clash) continue;
        // the door (+z of the model) looks at the street
        const hk = bi === 3 ? K_ADOBE + vt : bi === 1 ? K_HOUSE + 16 * (h > BIOME_SHAPE.snowLine - 30 ? V_SNOW : V_CHALET) : K_HOUSE + vt;
        add(x, h - 0.35, z, 0.9 + 0.35 * s1, atan2(-sin(a) * -side, cos(a) * -side) + (s2 - 0.5) * 0.15, hk, s2); k++;
      }
      // the windmill on the highest gentle spot around
      let bx = 0, bz = 0, bh = -1;
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + th, d = v.r + 55, x = X + cos(a) * d, z = Z + sin(a) * d, h = terrain(x, z); if (h > bh && hypot(TO[1], TO[2]) < 0.4 && TO[4] > 0.7) { bh = h; bx = x; bz = z; } }
      if (bh > 4) add(bx, bh - 0.3, bz, 1.1, atan2(X - bx, Z - bz), K_MILL + vt, R());
      // down the slope to the sea: a jetty and boats
      let x = X, z = Z, found = false;
      for (let k = 0; k < 70; k++) { const h = terrain(x, z), g = hypot(TO[1], TO[2]); if (h < 0.5) { found = true; break; } if (g < 1e-4) break; x -= TO[1] / g * 12; z -= TO[2] / g * 12; }
      if (found) {
        terrain(x, z); let g = hypot(TO[1], TO[2]) || 1, dx = -TO[1] / g, dz = -TO[2] / g;
        // step back to dry sand, then run the deck out to sea
        for (let k = 0; k < 6 && terrain(x, z) < 0.9; k++) { x -= dx * 3; z -= dz * 3; }
        if (terrain(x + dx * 46, z + dz * 46) < -0.6) {
          add(x, 0, z, 1, atan2(dx, dz), K_JETTY + vt, R());
          const nb = 2 + floor(R() * 3);
          for (let k = 0; k < nb; k++) { const al = 22 + R() * 70, la = (R() < 0.5 ? -1 : 1) * (9 + R() * 26), bx2 = x + dx * al - dz * la, bz2 = z + dz * al + dx * la, s = R(), yw = R() * TAU; if (terrain(bx2, bz2) < -1.2) add(bx2, 0, bz2, 0.9 + 0.5 * s, yw, K_BOAT, s); }
        }
      }
      // a lighthouse on the first headland found around the village
      for (let k = 0; k < 30; k++) {
        const a = th + k * 2.4, d = 110 + (k % 6) * 75, lx = X + cos(a) * d, lz = Z + sin(a) * d, h = terrain(lx, lz);
        if (h > 5 && h < 34 && TO[4] > 0.6 && hypot(TO[1], TO[2]) < 0.5 && terrain(lx + cos(a) * 80, lz + sin(a) * 80) < 0.5 && terrain(lx + cos(a) * 150, lz + sin(a) * 150) < -0.5) { add(lx, h - 0.4, lz, 1, a, K_LIGHT + vt, R()); break; }
      }
    } else {
      // no village: now and then a boat out on the open water, or a lone lighthouse on a rock of coast
      for (let k = 0; k < 3; k++) { const x = (cx + R()) * CV, z = (cz + R()) * CV, s = R(), yw = R() * TAU, h = terrain(x, z); if (h < -4 && TO[4] > 0.12 && s < 0.55) add(x, 0, z, 1 + 0.6 * s, yw, K_BOAT, s); }
    }
    // the cold sea carries icebergs, alone and in small packs
    if (bw[2] > 0.3) {
      const ni = floor(R() * 2.4 * bw[2]);
      for (let k = 0; k < ni; k++) { const x = (cx + R()) * CV, z = (cz + R()) * CV, s = R(), yw = R() * TAU, h = terrain(x, z); if (h < -7) add(x, -0.6, z, 0.5 + 3.2 * s * s, yw, K_ICE, s); }
    }
    vN[i] = n;
  }

  // ---- compact the slots into the GPU lists
  let dirtyT = true, dirtyV = true, lastX = 1e9, lastZ = 1e9;
  function rebuildTrees(cx, cz) {
    const hi2 = HI_R * HI_R; for (const k of TREE_L) L[k].n = 0;
    for (let i = 0; i < NSLOT; i++) {
      const n = tN[i]; if (!n) continue;
      const sx = tPos[i * 2] - cx, sz = tPos[i * 2 + 1] - cz, d2 = sx * sx + sz * sz, near = d2 < hi2;
      if (d2 > FAR_R * FAR_R) continue;
      for (let k = 0; k < n; k++) {
        const o = (i * PER + k) * 8, kk = floor(tData[o + 5] + 0.001), kind = kk & 15;
        if (kind === K_ROCK) { push(L[K_ROCK], tData, o); continue; }
        if (near && push(L[kind], tData, o)) continue;
        // far: the same slot data with the kind folded into the seed (0 .. .5 broadleaf, .5 .. .8 pine, .8 .. 1 palm)
        const l = L[K_FAR]; if (l.n >= l.cap) continue;
        const a = l.arr, q = l.n++ * 8, sd = tData[o + 5] - kk;
        for (let j = 0; j < 8; j++) a[q + j] = tData[o + j];
        a[q + 5] = K_FAR + (kk - kind) + (kind === K_LEAF ? sd * 0.49 : kind === K_PINE ? 0.51 + sd * 0.28 : 0.81 + sd * 0.18);
      }
    }
    for (const k of TREE_L) flush(L[k]);
    lastX = cx; lastZ = cz; dirtyT = false;
  }
  function rebuildVillages() {
    for (const k of VILL_L) L[k].n = 0;
    for (let i = 0; i < NCELL; i++) for (let k = 0, n = vN[i]; k < n; k++) { const o = (i * PERV + k) * 8; push(L[floor(vData[o + 5] + 0.001) & 15], vData, o); }
    for (const k of VILL_L) flush(L[k]);
    dirtyV = false;
  }

  // ---- stomp effects: a ring buffer of particles
  const NFX = [900, 600, 360][tier], fxA = new Float32Array(NFX * 12), fxB = new THREE.InstancedInterleavedBuffer(fxA, 12, 1); fxB.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < NFX; i++) fxA[i * 12 + 3] = -1e4;
  const fg = new THREE.InstancedBufferGeometry();
  fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); fg.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1));
  fg.setAttribute('pA', new THREE.InterleavedBufferAttribute(fxB, 4, 0)); fg.setAttribute('pB', new THREE.InterleavedBufferAttribute(fxB, 4, 4)); fg.setAttribute('pC', new THREE.InterleavedBufferAttribute(fxB, 4, 8));
  fg.instanceCount = NFX; fg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const fxMat = worldMaterial({ vert: V_FX, frag: F_FX, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  const fx = new THREE.Mesh(fg, fxMat); fx.frustumCulled = false; fx.renderOrder = 15; fx.visible = false; group.add(fx);
  let fxHead = 0, fxDirty = false, fxUntil = -1;
  function emit(x, y, z, t0, vx, vy, vz, kind, size, seed, colour, life) {
    const o = fxHead * 12; fxHead = (fxHead + 1) % NFX;
    fxA[o] = x; fxA[o + 1] = y; fxA[o + 2] = z; fxA[o + 3] = t0; fxA[o + 4] = vx; fxA[o + 5] = vy; fxA[o + 6] = vz; fxA[o + 7] = kind;
    fxA[o + 8] = size; fxA[o + 9] = seed; fxA[o + 10] = colour; fxA[o + 11] = life; fxDirty = true;
  }

  // what flies off a flattened thing: [colours...] by kind
  const BITS = { [K_LEAF]: [1, 2, 1, 5], [K_PINE]: [2, 2, 1, 4], [K_PALM]: [1, 5, 1, 0], [K_HOUSE]: [3, 4, 5, 7, 6], [K_CHURCH]: [4, 6, 5, 7], [K_MILL]: [4, 7, 5, 6], [K_LIGHT]: [3, 4, 7, 5], [K_JETTY]: [0, 0, 4], [K_BOAT]: [4, 6, 7, 3], [K_CACTUS]: [1, 2, 5, 7], [K_ROCK]: [0, 0, 4], [K_ADOBE]: [0, 4, 5, 7, 3], [K_ICE]: [4, 6, 4] };
  const isBuilt = (k) => (k >= K_HOUSE && k <= K_BOAT) || k === K_ADOBE;
  let stomps = 0, flattened = 0, bitsLeft = 0;
  // what stomp() returns (one reused object): how many things went flat, and the seconds until the first springs back
  const out = { flattened: 0, springBack: 0 };
  function hit(data, o, x, z, r, now) {
    const dx = data[o] - x, dz = data[o + 2] - z, d = hypot(dx, dz), kk = floor(data[o + 5] + 0.001), kind = kk & 15;
    if (d < r * 1.15) {
      if (now - data[o + 6] < 1 && data[o + 7] > 0) return false;
      data[o + 6] = now; data[o + 7] = 1; flattened++; out.flattened++;
      { const hold = 3.2 + 3 * (data[o + 5] - kk); if (out.springBack === 0 || hold < out.springBack) out.springBack = hold; }
      const cols = BITS[kind], nb = min(bitsLeft, isBuilt(kind) ? 7 : 4), sc = r * 0.1;
      for (let k = 0; k < nb; k++) { const a = R() * TAU, sp = (0.7 + R() * 1.3) * r; emit(data[o], data[o + 1] + 2, data[o + 2], now, cos(a) * sp + dx * 0.4, (2.6 + R() * 2.4) * sqrt(r) * 3.2, sin(a) * sp + dz * 0.4, 1, sc * (0.5 + R()), R(), cols[floor(R() * cols.length)], 2.2 + R() * 1.2); }
      bitsLeft -= nb;
      return true;
    }
    if (d < r * 4.2) {
      // the ground wave reaches it a moment later and tosses it up; the closer, the higher
      const k = 1 - (d - r) / (r * 3.2), h = max(0.3, r * 0.95 * k) * (isBuilt(kind) ? 0.75 : 1);
      if (now - data[o + 6] < 0.8) return false;
      data[o + 6] = now + (d - r) / (r * 9); data[o + 7] = -h; return true;
    }
    return false;
  }
  function stomp(x, z, r) {
    const now = G.uTime.value, y = max(terrain(x, z), 0), reach = r * 4.2; stomps++; bitsLeft = [70, 50, 30][tier]; out.flattened = 0; out.springBack = 0;
    seedR(stomps, floor(x), floor(z));
    for (let i = 0; i < NSLOT; i++) {
      const n = tN[i]; if (!n || hypot(tPos[i * 2] - x, tPos[i * 2 + 1] - z) > reach + 50) continue;
      for (let k = 0; k < n; k++) if (hit(tData, (i * PER + k) * 8, x, z, r, now)) dirtyT = true;
    }
    for (let i = 0; i < NCELL; i++) for (let k = 0, n = vN[i]; k < n; k++) if (hit(vData, (i * PERV + k) * 8, x, z, r, now)) dirtyV = true;
    // dust all around the foot, a second slower ring, and the ground ring
    const wet = y < 0.3, nd = [22, 16, 10][tier];
    for (let k = 0; k < nd; k++) { const a = (k + R()) / nd * TAU, sp = r * (1.3 + R() * 1.1); emit(x + cos(a) * r * 0.8, y + r * 0.08, z + sin(a) * r * 0.8, now, cos(a) * sp, r * 0.25, sin(a) * sp, 0, r * (0.6 + 0.35 * R()), R(), wet ? 4 : 0, 1.5 + R() * 1.1); }
    for (let k = 0; k < nd / 2; k++) { const a = R() * TAU, d = R() * r * 0.7; emit(x + cos(a) * d, y + r * 0.1, z + sin(a) * d, now + 0.05, cos(a) * r * 0.3, r * 0.9, sin(a) * r * 0.3, 0, r * 0.5, R(), wet ? 4 : 0, 1.9 + R()); }
    emit(x, y + 0.35 + r * 0.02, z, now, 0, 0, 0, 2, r, R(), 0, 0.9);
    // a little confetti of grass even on a bare meadow
    for (let k = 0; k < 8 && bitsLeft > 0; k++, bitsLeft--) { const a = R() * TAU, sp = (0.5 + R()) * r; emit(x + cos(a) * r * 0.9, y + 0.5, z + sin(a) * r * 0.9, now, cos(a) * sp, (2 + R() * 2) * sqrt(r) * 3, sin(a) * sp, 1, r * 0.06 * (0.6 + R()), R(), wet ? 4 : 1, 1.6 + R()); }
    fxUntil = now + 4;
    return out;
  }

  // ---- per frame
  let first = true, camX = 0, camZ = 0;
  // The slots in order of distance from the camera's cell, nearest first: (dx, dz) offsets of -n/2 .. n/2 - 1 a side.
  // After a jump (a teleport, up from the sea floor, down from space) every slot is stale at once; they are refilled
  // over the next frames, the near ones first, within GROW_MS a frame. (Before, the budget of 260 slots ran out and
  // set the "first fill" flag again, so the next frame refilled everything at once: 21 to 29 ms in one frame on a fast
  // computer at High after a jump, several times that on a phone.)
  const order = (n) => { const h = n >> 1, a = []; for (let z = -h; z < h; z++) for (let x = -h; x < h; x++) a.push([x * x + z * z, x, z]); a.sort((p, q) => p[0] - q[0]); const o = new Int16Array(a.length * 2); a.forEach((p, i) => { o[i * 2] = p[1]; o[i * 2 + 1] = p[2]; }); return o; };
  const TORD = order(NS), VORD = order(NV), GROW_MS = 2;
  function goRound(dx, dz) {
    const cs = round(dx / S), cs2 = round(dz / S), cv = round(dx / CV), cv2 = round(dz / CV);
    for (let i = 0; i < NSLOT; i++) { if (tCell[i * 2] === 1 << 30) continue; tCell[i * 2] += cs; tCell[i * 2 + 1] += cs2; tPos[i * 2] += dx; tPos[i * 2 + 1] += dz; for (let k = 0, n = tN[i]; k < n; k++) { const o = (i * PER + k) * 8; tData[o] += dx; tData[o + 2] += dz; } }
    for (let i = 0; i < NCELL; i++) { if (vCell[i * 2] === 1 << 30) continue; vCell[i * 2] += cv; vCell[i * 2 + 1] += cv2; vPos[i * 3] += dx; vPos[i * 3 + 1] += dz; for (let k = 0, n = vN[i]; k < n; k++) { const o = (i * PERV + k) * 8; vData[o] += dx; vData[o + 2] += dz; } }
    for (let i = 0; i < NFX; i++) { fxA[i * 12] += dx; fxA[i * 12 + 2] += dz; }
    fxDirty = true; dirtyT = dirtyV = true; lastX += dx; lastZ += dz;
  }
  function update(dt, camera, P, env) {
    const now = G.uTime.value;
    group.visible = !(env.under && env.alt < -12) && env.alt < 9000;
    beamG.instanceCount = lightL.n; beams.visible = lightL.n > 0 && G.uNk.value.w > 0.01 && !env.under;   // (the beams: at night, out of the water)
    if (fxDirty) { fxB.needsUpdate = true; fxDirty = false; }
    fx.visible = now < fxUntil;
    if (!group.visible) return;
    const cx = camera.position.x, cz = camera.position.z;
    if (abs(cx - camX) > W / 2 || abs(cz - camZ) > W / 2) goRound(round((cx - camX) / W) * W, round((cz - camZ) / W) * W);
    camX = cx; camZ = cz;
    // slots that wrapped get new contents, nearest first, within GROW_MS a frame (all at once only on the first fill,
    // behind the loading screen); the slot of world cell k is k modulo the grid's side, as before
    const end = first ? Infinity : performance.now() + GROW_MS; first = false;
    const tcx = floor(cx / S), tcz = floor(cz / S);
    for (let j = 0, k = 0; j < NSLOT; j++) {
      const kx = tcx + TORD[j * 2], kz = tcz + TORD[j * 2 + 1], i = (kz & (NS - 1)) * NS + (kx & (NS - 1));
      if (kx !== tCell[i * 2] || kz !== tCell[i * 2 + 1]) {
        if ((++k & 7) === 0 && performance.now() > end) break;
        tCell[i * 2] = kx; tCell[i * 2 + 1] = kz; const was = tN[i]; growTrees(i, kx, kz); if (was || tN[i]) dirtyT = true;
      }
    }
    const ccx = floor(cx / CV), ccz = floor(cz / CV);
    for (let j = 0, k = 0; j < NCELL; j++) {
      const kx = ccx + VORD[j * 2], kz = ccz + VORD[j * 2 + 1], i = (kz & (NV - 1)) * NV + (kx & (NV - 1));
      if (kx !== vCell[i * 2] || kz !== vCell[i * 2 + 1]) {
        if (k++ && performance.now() > end) break; // (one village a frame at least, so they never wait behind the trees)
        vCell[i * 2] = kx; vCell[i * 2 + 1] = kz; const was = vN[i]; growVillage(i, kx, kz); if (was || vN[i]) dirtyV = true;
      }
    }
    const mv = hypot(cx - lastX, cz - lastZ);
    if (dirtyT && (mv > 1 || L[K_FAR].n === 0 || true) || mv > 40) rebuildTrees(cx, cz);
    if (dirtyV) rebuildVillages();
  }
  function stats() {
    let tris = NFX * 2, calls = 1, things = 0;
    for (const k in L) { tris += L[k].n * L[k].tris; if (L[k].n) calls++; things += L[k].n; }
    return { tris, calls, things, farTrees: L[K_FAR].n, nearTrees: L[K_LEAF].n + L[K_PINE].n + L[K_PALM].n, cacti: L[K_CACTUS].n, rocks: L[K_ROCK].n, icebergs: L[K_ICE].n, houses: L[K_HOUSE].n + L[K_ADOBE].n, churches: L[K_CHURCH].n, mills: L[K_MILL].n, lighthouses: L[K_LIGHT].n, jetties: L[K_JETTY].n, boats: L[K_BOAT].n, stomps, flattened };
  }
  // for tests and captures: where the nearest village is
  function nearestVillage(x, z) {
    let b = -1, bd = 1e18; for (let i = 0; i < NCELL; i++) { if (!vPos[i * 3 + 2]) continue; const d = hypot(vPos[i * 3] - x, vPos[i * 3 + 1] - z); if (d < bd) { bd = d; b = i; } }
    return b < 0 ? null : { x: vPos[b * 3], z: vPos[b * 3 + 1], d: bd };
  }
  // how high the buildings ahead rise, seen from (cx, cy, cz) looking along yaw (sin, -cos), within hw radians either
  // side and dmax metres: an angle above the level (-1 when none). For what must show over the roofs (the New Year's show)
  const TALL = { [K_HOUSE]: [11.5, 7], [K_CHURCH]: [32, 14], [K_MILL]: [29, 13], [K_LIGHT]: [22, 6], [K_ADOBE]: [10, 7] };
  function skyline(cx, cy, cz, yaw, hw, dmax) {
    let a = -1; const sx = sin(yaw), sz = -cos(yaw);
    for (let i = 0; i < NCELL; i++) {
      const n = vN[i]; if (!n || hypot(vPos[i * 3] - cx, vPos[i * 3 + 1] - cz) > dmax + 400) continue;
      for (let k = 0; k < n; k++) {
        const o = (i * PERV + k) * 8, t = TALL[floor(vData[o + 5] + 0.001) & 15]; if (!t) continue;
        const dx = vData[o] - cx, dz = vData[o + 2] - cz, along = dx * sx + dz * sz, d = hypot(dx, dz), w = t[1] * vData[o + 3];
        if (along <= 0 || d > dmax || abs(atan2(dx * sz - dz * sx, along)) - atan2(w, d) > hw) continue;
        a = max(a, atan2(vData[o + 1] + t[0] * vData[o + 3] - cy, max(1, d - w)));
      }
    }
    return a;
  }
  // for tests and captures: where the nearest lighthouse in the lists is
  function nearestLighthouse(x, z) {
    let b = -1, bd = 1e18; const A = lightL.arr; for (let i = 0; i < lightL.n; i++) { const d = hypot(A[i * 8] - x, A[i * 8 + 2] - z); if (d < bd) { bd = d; b = i; } }
    return b < 0 ? null : { x: A[b * 8], y: A[b * 8 + 1], z: A[b * 8 + 2], d: bd };
  }
  return { group, update, stomp, stats, nearestVillage, nearestLighthouse, skyline, beams };
}
