import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';
import { RIVER_GLSL } from './rivers.js';

const { sin, cos, PI, hypot, max, min, sqrt, pow } = Math;

// ---------------------------------------------------------------- shapes (a unit long, nose at +z, back up at +y)
// Each kind's template: positions, normals, part numbers (0..7) and triangles.
function builder() {
  const P = [], N = [], T = [], I = [];
  const v = (p, n, t) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); T.push(t); return P.length / 3 - 1; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  // a flat triangle, its own normal
  const tri = (a, b, c, t) => { const n = unit(cross(sub(b, a), sub(c, a))); I.push(v(a, n, t), v(b, n, t), v(c, n, t)); };
  // a smooth surface F(u, w), u and w in 0..1 (w goes round when `round`); out(p) says roughly which way is out
  const surf = (nu, nw, F, t, out, round = true) => {
    const base = P.length / 3, cols = round ? nw : nw + 1, e = 1e-3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j < cols; j++) {
      const u = i / nu, w = j / nw, p = F(u, w);
      const du = sub(F(min(u + e, 1), w), F(max(u - e, 0), w)), dw = sub(F(u, w + e), F(u, w - e));
      let n = cross(du, dw); const o = out(p);
      if (hypot(...n) < 1e-9) n = o; else if (dot(n, o) < 0) n = [-n[0], -n[1], -n[2]];
      v(p, unit(n), t);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) {
      const j1 = round ? (j + 1) % nw : j + 1, a = base + i * cols + j, b = base + i * cols + j1, c = a + cols, d = b + cols;
      for (const [x, y, z] of [[a, c, b], [b, c, d]]) {   // wound so that the front face is the outer one
        const pa = P.slice(x * 3, x * 3 + 3), g = cross(sub(P.slice(y * 3, y * 3 + 3), pa), sub(P.slice(z * 3, z * 3 + 3), pa));
        const nn = [N[x * 3] + N[y * 3] + N[z * 3], N[x * 3 + 1] + N[y * 3 + 1] + N[z * 3 + 1], N[x * 3 + 2] + N[y * 3 + 2] + N[z * 3 + 2]];
        if (hypot(...g) < 1e-12) continue;
        I.push(...(dot(g, nn) >= 0 ? [x, y, z] : [x, z, y]));
      }
    }
  };
  // an ellipsoid round c
  const blob = (c, r, nu, nw, t) => surf(nu, nw, (u, w) => {
    const la = PI * (u - 0.5), lo = 2 * PI * w;
    return [c[0] + r[0] * cos(la) * cos(lo), c[1] + r[1] * sin(la), c[2] + r[2] * cos(la) * sin(lo)];
  }, t, (p) => sub(p, c));
  return { P, N, T, I, tri, surf, blob, sub };
}

// 0: a small whale. Parts: 0 body, 1 flukes, 2 flippers, 3 its spout
function whale() {
  const B = builder();
  const rad = (u) => pow(sin(PI * pow(u, 0.55)), 0.75);
  const z = (u) => 0.5 - 0.95 * u;
  B.surf(14, 12, (u, w) => { u *= 0.95; const a = 2 * PI * w, r = rad(u); return [0.17 * r * cos(a), 0.155 * r * sin(a) * (sin(a) < 0 ? 0.92 : 1), z(u)]; }, 0, (p) => [p[0], p[1], 0.0001]);
  const zt = z(0.95), rt = 0.17 * rad(0.95);
  B.tri([0, 0.004, zt + 0.02], [0.24, 0.03, zt - 0.17], [0.07, 0, zt - 0.12], 1); B.tri([0, 0.004, zt + 0.02], [-0.07, 0, zt - 0.12], [-0.24, 0.03, zt - 0.17], 1);
  B.tri([0, 0.004, zt + 0.02], [0.07, 0, zt - 0.12], [0, 0, zt - 0.08], 1); B.tri([0, 0.004, zt + 0.02], [0, 0, zt - 0.08], [-0.07, 0, zt - 0.12], 1);
  for (let j = 0; j < 12; j++) { const a = 2 * PI * j / 12, b = 2 * PI * (j + 1) / 12; B.tri([rt * cos(b), 0.92 * rt * sin(b), zt], [rt * cos(a), 0.92 * rt * sin(a), zt], [0, 0, zt - 0.025], 0); }   // (its tail's end)
  for (const s of [-1, 1]) B.tri([s * 0.13, -0.08, 0.20], [s * 0.33, -0.17, 0.05], [s * 0.13, -0.09, 0.07], 2);
  // the spout: a column of round drops that opens into a fan (made at full size; the shader grows it and lets it fall)
  const drops = [[0, 0.22, 0.30, 0.035], [0, 0.31, 0.30, 0.04], [0, 0.40, 0.30, 0.045], [0.06, 0.47, 0.30, 0.04], [-0.06, 0.47, 0.30, 0.04], [0.12, 0.47, 0.29, 0.035], [-0.12, 0.47, 0.29, 0.035], [0, 0.48, 0.34, 0.04], [0, 0.47, 0.25, 0.035]];
  for (const d of drops) B.blob([d[0], d[1], d[2]], [d[3], d[3], d[3]], 4, 6, 3);
  return B;
}
// 1: a manta ray: one sheet, a broad head, long pointed wings (the leading edge rounded, the trailing one hollow), two
// curled fins in front, a thin tail. Parts: 0 body, 1 head fins, 2 tail
function manta() {
  const B = builder();
  B.surf(7, 16, (u, w) => {
    const s = 2 * w - 1, a = Math.abs(s), front = 0.20 - 0.05 * a - 0.30 * pow(a, 2.5), back = -0.22 + 0.55 * a - 0.48 * a * a, zz = back + (front - back) * u;
    const bump = 0.06 * pow(max(0, 1 - s * s * 5), 1.5) * sin(PI * pow(u, 0.8));
    return [0.5 * sin(s * PI / 2) * (0.6 + 0.4 * a), bump - 0.02 * a, zz];
  }, 0, () => [0, 1, 0], false);
  for (const s of [-1, 1]) { B.tri([s * 0.045, 0, 0.19], [s * 0.10, 0, 0.17], [s * 0.07, -0.03, 0.29], 1); }
  B.tri([0.015, 0, -0.2], [-0.015, 0, -0.2], [0, 0.004, -0.8], 2); B.tri([0, 0.015, -0.2], [0, -0.008, -0.2], [0, 0.004, -0.8], 2);
  return B;
}
// 2: a jellyfish: a bell (up along +y), four frilled ribbons and four thin streamers below. Parts: 0 bell, 1 ribbon, 2 streamer
function jelly() {
  const B = builder();
  B.surf(6, 16, (u, w) => {
    const ph = u * 1.78, a = 2 * PI * w, sc = 1 + 0.06 * sin(a * 8) * u * u, r = 0.25 * sin(ph) * sc;
    return [r * cos(a), 0.2 * cos(ph) + 0.02, r * sin(a)];
  }, 0, (p) => [p[0], p[1] - 0.0, p[2]]);
  for (let k = 0; k < 8; k++) {
    const a = 2 * PI * (k + 0.5) / 8, ribbon = k % 2 === 0, R = ribbon ? 0.07 : 0.2, L = ribbon ? 0.85 : 1.05, W = ribbon ? 0.055 : 0.014, n = 8;
    const cx = R * cos(a), cz = R * sin(a), tx = -sin(a), tz = cos(a);
    const t = ribbon ? 1 : 2, base = B.P.length / 3;
    for (let i = 0; i <= n; i++) {
      const u = i / n, wd = W * (1 - 0.7 * u) * (ribbon ? 1 + 0.35 * sin(u * 19) : 1), y = -0.01 - L * u;
      for (const sd of [-1, 1]) { B.P.push(cx + tx * wd * sd, y, cz + tz * wd * sd); B.N.push(cos(a), 0, sin(a)); B.T.push(t); }
    }
    for (let i = 0; i < n; i++) { const a0 = base + i * 2; B.I.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  }
  return B;
}
// 3: a turtle: a domed shell, a head, four flippers. Parts: 0 shell, 1 head, 2 front flippers, 3 back flippers
function turtle() {
  const B = builder();
  B.surf(9, 16, (u, w) => {
    const la = PI * (u - 0.5), lo = 2 * PI * w;
    return [0.27 * cos(la) * cos(lo), (la > 0 ? 0.16 : 0.055) * sin(la), 0.34 * cos(la) * sin(lo)];
  }, 0, (p) => p);
  B.blob([0, 0.015, 0.40], [0.075, 0.07, 0.10], 5, 8, 1);
  B.blob([0, -0.005, 0.30], [0.06, 0.05, 0.08], 3, 6, 1);
  for (const s of [-1, 1]) {
    const a = [s * 0.2, -0.005, 0.2], b = [s * 0.2, -0.01, 0.06], c = [s * 0.52, -0.03, -0.02], d = [s * 0.40, -0.02, 0.15];
    B.tri(a, b, d, 2); B.tri(b, c, d, 2);
    B.tri([s * 0.16, -0.01, -0.22], [s * 0.12, -0.01, -0.3], [s * 0.34, -0.02, -0.38], 3);
  }
  B.tri([0.04, 0, -0.32], [-0.04, 0, -0.32], [0, -0.01, -0.44], 3);
  return B;
}
// 4: a folded paper bird: a keel, a long neck and head, a raised tail, two wings with a fold. Parts: 0 body, 1 wings
function paper() {
  const B = builder();
  B.tri([0, 0, 0.26], [0, 0, -0.24], [0, -0.12, 0.0], 0);
  B.tri([0, 0, 0.18], [0, 0, 0.30], [0, 0.26, 0.46], 0); B.tri([0, 0.26, 0.46], [0, 0.22, 0.44], [0, 0.21, 0.58], 0);
  B.tri([0, 0, -0.16], [0, 0, -0.28], [0, 0.24, -0.50], 0);
  for (const s of [-1, 1]) { B.tri([0, 0, 0.14], [s * 0.22, 0.05, 0.02], [0, 0, -0.14], 1); B.tri([s * 0.22, 0.05, 0.02], [s * 0.56, 0.03, -0.10], [0, 0, -0.14], 1); }
  return B;
}
// 5: a puffer fish as round as a balloon: soft spines, big eyes, a little tail and two busy fins.
// Parts: 0 body, 1 spines, 2 side fins, 3 tail
function puffer() {
  const B = builder(), R = [0.3, 0.28, 0.32];
  B.blob([0, 0, 0], R, 8, 12, 0);
  for (let k = 0; k < 16; k++) {
    const la = -0.35 + 1.25 * ((k * 0.618) % 1), lo = 2 * PI * ((k * 0.381 + 0.13) % 1);
    const d = [cos(la) * cos(lo), sin(la), cos(la) * sin(lo)], b = [d[0] * R[0] * 0.97, d[1] * R[1] * 0.97, d[2] * R[2] * 0.97];
    if (d[2] > 0.75) continue;   // (none on its face)
    const tip = [b[0] + d[0] * 0.09, b[1] + d[1] * 0.09, b[2] + d[2] * 0.09];
    const ax = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], t1 = [d[1] * ax[2] - d[2] * ax[1], d[2] * ax[0] - d[0] * ax[2], d[0] * ax[1] - d[1] * ax[0]];
    const l1 = hypot(...t1), u1 = t1.map((x) => x / l1), u2 = [d[1] * u1[2] - d[2] * u1[1], d[2] * u1[0] - d[0] * u1[2], d[0] * u1[1] - d[1] * u1[0]];
    const c = [0, 1, 2].map((i) => { const a = i * 2 * PI / 3; return [0, 1, 2].map((j) => b[j] + 0.035 * (u1[j] * cos(a) + u2[j] * sin(a))); });
    B.tri(c[0], c[1], tip, 1); B.tri(c[1], c[2], tip, 1); B.tri(c[2], c[0], tip, 1);
  }
  for (const s of [-1, 1]) B.tri([s * 0.27, -0.02, 0.08], [s * 0.42, 0.04, 0.0], [s * 0.27, -0.06, -0.02], 2);
  B.tri([0, 0.03, -0.3], [0, 0.13, -0.47], [0, -0.1, -0.46], 3);
  return B;
}

// 6: a blossom tree (a unit high). Parts: 0 trunk, 1 crown
function tree() {
  const B = builder();
  B.surf(3, 6, (u, w) => { const r = 0.055 * (1 - 0.35 * u); return [r * cos(2 * PI * w), 0.5 * u - 0.02, r * sin(2 * PI * w)]; }, 0, (p) => [p[0], 0, p[2]]);
  B.blob([0, 0.62, 0], [0.30, 0.22, 0.30], 5, 7, 1); B.blob([0.16, 0.74, 0.06], [0.2, 0.17, 0.2], 4, 6, 1); B.blob([-0.12, 0.76, -0.1], [0.19, 0.16, 0.19], 4, 6, 1);
  return B;
}
// 7: a round flowering bush (a unit high). Part 1
function bush() {
  const B = builder();
  B.blob([0, 0.42, 0], [0.62, 0.48, 0.55], 4, 7, 1); B.blob([0.42, 0.3, 0.2], [0.4, 0.32, 0.38], 3, 6, 1);
  return B;
}

// 8: a butterfly (a unit across). Parts: 0 body, 1 wings
function butterfly() {
  const B = builder();
  B.blob([0, 0, 0], [0.03, 0.03, 0.22], 3, 4, 0);
  for (const s of [-1, 1]) {
    B.tri([0, 0, 0.08], [s * 0.5, 0.04, 0.3], [s * 0.46, 0, -0.06], 1); B.tri([0, 0, 0.08], [s * 0.46, 0, -0.06], [s * 0.04, 0, -0.04], 1);
    B.tri([0, 0, -0.02], [s * 0.38, -0.02, -0.12], [s * 0.2, 0, -0.38], 1); B.tri([0, 0, -0.02], [s * 0.2, 0, -0.38], [s * 0.02, 0, -0.2], 1);
  }
  return B;
}

// ---------------------------------------------------------------- who flies where
// Each creature: its kind; a way: the middle of its round (X, Z), its radius (m; under 0: a figure of eight), where
// on it it starts; how fast it goes round (radians a second, signed), its height over the water (m), how far it rises
// and falls (m), how the eight is turned; its size (m), colour 0..1, a phase, and a step sideways (flocks).
function cast() {
  let seed = 4242; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const L = [], between = (a, b) => a + (b - a) * rnd(), sgn = () => (rnd() < 0.35 ? -1 : 1);
  const at = (r0, r1) => { const r = between(r0, r1), a = rnd() * 2 * PI; return [r * cos(a), r * sin(a)]; };
  const beach = [-0.8, 0.6];   // which way the beach lies from the lake's middle (the arrival place)
  const add = (kind, c, R, v, h, bob, size, extra = {}) => L.push({ kind, c, R, th: extra.th ?? rnd() * 2 * PI, w: sgn() * v / Math.abs(R), h, bob, yaw: rnd() * PI,
    size, hue: extra.hue ?? rnd(), ph: extra.ph ?? rnd(), side: extra.side || 0, ...(extra.w ? { w: extra.w } : {}) });
  // small whales: wide slow rounds, high
  for (let i = 0; i < 6; i++) add(0, at(0, 600), between(2600, 5200), between(9, 13), between(600, 1350), between(40, 110), between(180, 300));
  add(0, at(1000, 2000), 9000, 14, 1400, 120, 290);
  // manta rays: rounds and eights round the lake
  for (let i = 0; i < 14; i++) { const eight = rnd() < 0.5; add(1, at(1500, 3800), (eight ? -1 : 1) * between(650, 1500), between(10, 16), between(260, 1150), between(30, 90), between(80, 200)); }
  // jellyfish: in five swarms, two near the beach, drifting slowly up and down
  const swarms = [[beach[0] * 2000, beach[1] * 2000], [beach[0] * 3300 + 500, beach[1] * 3300 + 400], at(2300, 3000), at(2300, 3000), at(3500, 4500)];
  for (let i = 0; i < 22; i++) { const s = swarms[i % 5], c = [s[0] + between(-350, 350), s[1] + between(-350, 350)];
    add(2, c, between(60, 260), between(0.8, 2), between(110, 520), between(50, 140), between(35, 105)); }
  // turtles
  for (let i = 0; i < 9; i++) add(3, at(0, 900), between(1800, 4000), between(6, 9), between(300, 950), between(30, 80), between(65, 140));
  // paper birds: four flocks of five, and singles
  for (let f = 0; f < 4; f++) {
    const c = at(1800, 4200), R = (rnd() < 0.5 ? -1 : 1) * between(500, 1300), v = between(14, 19), w = sgn() * v / Math.abs(R), th = rnd() * 2 * PI, h = between(140, 700), hue = rnd(), ph = rnd();
    for (let k = 0; k < 5; k++) add(4, c, R, v, h + (k % 2) * 14 - 7, 25, between(24, 40), { w, th: th - Math.sign(w) * (k + 1 >> 1) * 70 / Math.abs(R), hue: (hue + k * 0.13) % 1, ph: (ph + k * 0.31) % 1, side: k === 0 ? 0 : (k % 2 ? 1 : -1) * 45 * (k + 1 >> 1) });
  }
  for (let i = 0; i < 5; i++) add(4, at(1700, 4800), (rnd() < 0.5 ? -1 : 1) * between(300, 900), between(13, 18), between(120, 800), between(20, 60), between(24, 44));
  // puffers: slow small loops, low, two groups by the beach
  for (let i = 0; i < 14; i++) { const c = i < 7 ? [beach[0] * between(2300, 3300) + between(-500, 500), beach[1] * between(2300, 3300) + between(-500, 500)] : at(1800, 4200);
    add(5, c, between(90, 380), between(2, 4), between(85, 420), between(15, 50), between(32, 75)); }
  // never down on the dog: within 1.5 km of the middle, everything flies high enough (the shader lifts them too);
  // over the water at least 90 m clear, over the beach and the land 170 m (heights count from the round water)
  for (const o of L) {
    let lo = 1e9, hi = 0; const Rr = Math.abs(o.R);
    for (let i = 0; i < 64; i++) { const t = (i / 64) * 2 * PI, x = o.R > 0 ? Rr * cos(t) : Rr * sin(t), z = o.R > 0 ? Rr * sin(t) : Rr * sin(t) * cos(t), r = hypot(o.c[0] + x, o.c[1] + z);
      lo = min(lo, r); hi = max(hi, r); }
    o.h = max(o.h, o.bob + 0.5 * o.size + (hi > 2450 ? 170 : 90));
    if (lo < 1500) o.h = max(o.h, 480 + o.bob + 0.4 * o.size);
  }
  return L;
}

// All over the world, not only round the lake: big floating animals in tiles of 12 km, and blossom trees and bushes
// in tiles of 1.2 km, each tile repeated round the camera (the vertex shader puts them on the round world, and on its
// ground; out where a tile ends they have faded away)
function castWide() {
  let seed = 977; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const L = [], between = (a, b) => a + (b - a) * rnd(), sq = (T) => [between(-T / 2, T / 2), between(-T / 2, T / 2)];
  const add = (kind, c, R, v, h, bob, size) => L.push({ kind, c, R, th: rnd() * 2 * PI, w: (rnd() < 0.4 ? -1 : 1) * v / Math.abs(R), h, bob, yaw: rnd() * PI, size, hue: rnd(), ph: rnd(), side: 0 });
  const KINDS = [[0, 5, 200, 300], [1, 11, 90, 200], [2, 12, 60, 120], [3, 8, 70, 140], [5, 10, 45, 85]];
  for (const [k, n, s0, s1] of KINDS) for (let i = 0; i < n; i++) { const size = between(s0, s1); add(k, sq(12000), (rnd() < 0.3 ? -1 : 1) * between(400, 1500), between(6, 13), between(50, 380) + 0.6 * size, between(20, 80), size); }
  for (let i = 0; i < 170; i++) add(6, sq(1200), 1, 0, 0, 0, between(16, 36));
  for (let i = 0; i < 140; i++) add(7, sq(1200), 1, 0, 0, 0, between(3, 8));
  for (let i = 0; i < 64; i++) add(8, sq(300), (rnd() < 0.5 ? -1 : 1) * between(3, 10), between(1.5, 4), between(2, 8), between(0.5, 2), between(1.8, 3.6));
  return L;
}

let KINDS = null;
export function flyersGeometry(wide) {
  const kinds = KINDS || (KINDS = [whale(), manta(), jelly(), turtle(), paper(), puffer(), tree(), bush(), butterfly()]), L = wide ? castWide() : cast();
  let nv = 0, ni = 0; for (const o of L) { nv += kinds[o.kind].P.length / 3; ni += kinds[o.kind].I.length; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), pt = new Float32Array(nv), A = new Float32Array(nv * 4), Bw = new Float32Array(nv * 4), C = new Float32Array(nv * 4);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let o0 = 0, i0 = 0;
  for (const o of L) {
    const K = kinds[o.kind], n = K.P.length / 3;
    pos.set(K.P, o0 * 3); nrm.set(K.N, o0 * 3);
    for (let i = 0; i < n; i++) {
      const q = (o0 + i) * 4; pt[o0 + i] = o.kind * 8 + K.T[i];
      A[q] = o.c[0]; A[q + 1] = o.c[1]; A[q + 2] = o.R; A[q + 3] = o.th; Bw[q] = o.w; Bw[q + 1] = o.h; Bw[q + 2] = o.bob; Bw[q + 3] = o.yaw;
      C[q] = o.size; C[q + 1] = o.hue; C[q + 2] = o.ph; C[q + 3] = o.side;
    }
    for (let i = 0; i < K.I.length; i++) idx[i0 + i] = K.I[i] + o0;
    o0 += n; i0 += K.I.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('aP', new THREE.BufferAttribute(pt, 1));
  g.setAttribute('aA', new THREE.BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.BufferAttribute(Bw, 4)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  g.userData = { count: L.length, tris: ni / 3, verts: nv };
  return g;
}

// ---------------------------------------------------------------- how they move
const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in float aP; in vec4 aA; in vec4 aB; in vec4 aC;
uniform vec3 uAt; uniform vec3 uX, uY, uZ; uniform vec4 uSea;
out vec3 vL; out vec3 vWp; out vec3 vN; out vec3 vK; out float vDay;
#ifdef WIDE
uniform vec3 uCamL; uniform vec4 uMound; uniform vec2 uBowl, uMid; uniform sampler2D uPondT; uniform vec4 uPondB;
uniform vec4 uRivM;   // the rivers' two axes across the lake's axis (rivers.js), from the lake's x and z: (x.e, z.e, x.n, z.n)
${RIVER_GLSL}
// the ground's distance from the world's middle at th radians from the lake's axis: the mound's ball, the bowl's
// ball inside it, land at the water's level in the bowl (uMound: the world's radius, the mound ball's centre and
// radius, its lake's level; uBowl: the bowl ball's centre and radius)
float groundAt(float th) {
  float sn = sin(th), cs = cos(th), hm = uMound.z * uMound.z - uMound.y * uMound.y * sn * sn, hb = uBowl.y * uBowl.y - uBowl.x * uBowl.x * sn * sn;
  float mound = hm > 0. ? uMound.y * cs + sqrt(hm) : 0., bowl = hb > 0. ? uBowl.x * cs - sqrt(hb) : 1e9;
  return max(uMound.x, min(mound, max(bowl, uMound.w + 1.)));
}
#endif
vec2 rot2(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
void main() {
  float kind = floor(aP / 8. + .01), part = aP - kind * 8., t = uTime, S = aC.x, ph = aC.z, R = abs(aA.z), th = aA.w + t * aB.x, w2 = aB.x * aB.x;
  // its way: a round, or a figure of eight; where, which way it goes, which way it turns
  vec2 q, dq, aq;
  if (aA.z > 0.) { q = R * vec2(cos(th), sin(th)); dq = R * aB.x * vec2(-sin(th), cos(th)); aq = -w2 * q; }
  else { q = rot2(R * vec2(sin(th), sin(th) * cos(th)), aB.w); dq = rot2(R * aB.x * vec2(cos(th), cos(2. * th)), aB.w); aq = rot2(-R * w2 * vec2(sin(th), 2. * sin(2. * th)), aB.w); }
  vec2 sd = normalize(vec2(dq.y, -dq.x) + 1e-6);
  vec2 c0 = aA.xy; float fade = 1.;
#ifdef WIDE
  // the tile round the camera: the camera's place on the map round the lake's axis (metres along the ground)
  vec3 cv = vec3(uCamL.x, uCamL.y + uSea.z, uCamL.z); float rc = length(cv.xz), thc = atan(rc, cv.y);
  vec2 camQ = cv.xz / max(rc, 1e-3) * thc * uMound.x;
  float T = kind > 7.5 ? 300. : kind > 5.5 ? 1200. : 12000.;
  c0 -= T * floor((c0 - camQ) / T + .5);
  fade = 1. - ss(.34 * T, .46 * T, length(c0 - camQ));
  if (kind > 5.5 && kind < 7.5) { fade *= ss(2600., 1200., length(cv) - groundAt(thc)); q = vec2(0.); dq = vec2(0., 1.); aq = vec2(0.); }   // (trees: still, and only from low)
  else if (kind > 7.5) fade *= ss(500., 200., length(cv) - groundAt(thc));   // (butterflies: round the duck, near the ground)
  else fade *= ss(6500., 8500., length(c0));   // (round the lake its own flyers are about)
#endif
  q += c0 + sd * aC.w;
  float bf = .05 + .05 * fract(ph * 7.31), y = aB.y + aB.z * sin(t * bf + ph * 31.), vy = aB.z * bf * cos(t * bf + ph * 31.);
  if (kind > 1.5 && kind < 2.5) { float pl = pow(.5 + .5 * sin(t * 1.3 + ph * 20.), 4.); y += 6. * pl; }
  float rho = length(q);
#ifndef WIDE
  y += ss(1750., 1450., rho) * max(0., 480. + .4 * S - y);       // never down on the dog
  y -= rho * rho / (2. * uSea.z);                                 // the water is round
#else
  if (kind > 5.5) { if (kind < 7.5) y = 0.; if (rho < 5700.) { vec2 up2 = vec2(q.y - uMid.y, q.x - uMid.x); fade *= step(30., (textureLod(uPondT, up2 * uPondB.x + .5, 0.).r - .5) * 1530.); }
    if (kind < 7.5 && fade > 0.) { vec2 rq = vec2(dot(uRivM.xy, q), dot(uRivM.zw, q)); fade *= step(10., riverAt(atan(rq.y, rq.x), rho, uMound.x * sin(rho / uMound.x), 10.).x); } }   // (no tree in a pond or a river)
#endif
  // its frame: forward along its way, nosing up or down as it rises or falls, banking into its turns
  float bank = kind < .5 ? 1.5 : kind < 1.5 ? 4. : kind < 2.5 ? 0. : kind < 3.5 ? 2. : kind < 4.5 ? 5. : .5;
  float tilt = kind > 1.5 && kind < 2.5 || kind > 4.5 ? 0. : 1.;
  vec3 fw = normalize(vec3(dq.x, .4 * vy * tilt, dq.y) + vec3(0., 0., 1e-5));
  vec3 up0 = vec3(0., 1., 0.) + vec3(aq.x, 0., aq.y) * (bank / 9.8);
  up0.xz = up0.xz / max(1., length(up0.xz) / .45);
  vec3 rt = normalize(cross(up0, fw)), up = cross(fw, rt);
  vec3 p = position, n = normal;
  if (kind < .5) {             // whale: a slow wave down its body, the flukes beat up and down; the spout now and then
    float back = .5 - p.z, k = t * (.6 + 30. / S) + ph * 9., amp = .006 + .05 * back * back;
    p.y += sin(back * 4. - k) * amp; n.z += (4. * cos(back * 4. - k) * amp + .1 * back * sin(back * 4. - k)) * n.y;
    if (part > 1.5 && part < 2.5) p.y += sin(t * .9 + ph * 7.) * (abs(p.x) - .13) * .45;
    if (part > 2.5) { float tp = fract(t / 13. + ph), g = ss(0., .06, tp) * (1. - ss(.1, .32, tp)); vec3 b = vec3(0., .16, .30);
      p = b + (p - b) * g * (1. + tp * 1.5); p.z -= tp * .7; p.y -= tp * tp * .5; }
  } else if (kind < 1.5) {     // manta: the wings flap in a slow wave from the body out, then it glides
    float ax = abs(p.x), fl = .35 + .65 * ss(-.3, .6, sin(t * .11 + ph * 13.)), a = .16 * fl, k = t * (1. + 25. / S) + ph * 11. - ax * 3.;
    float f = pow(ax * 2., 1.4); p.y += a * sin(k) * f;
    n.x -= sign(p.x) * a * (1.4 * pow(ax * 2., .4) * 2. * sin(k) - 3. * f * cos(k)) * n.y;
    if (part > 1.5) p.x += sin(t * 1.6 + p.z * 7. + ph * 5.) * (-p.z - .2) * .12;
  } else if (kind < 2.5) {     // jellyfish: the bell squeezes and opens; the ribbons sway below it
    float pl = pow(.5 + .5 * sin(t * 1.3 + ph * 20.), 4.);
    if (part < .5) { float s = (1. - .14 * pl * ss(.2, -.05, p.y)); p.xz *= s; p.y += .02 * pl; }
    else { float u = -p.y; p.xz *= 1. - .1 * pl; p.x += sin(t * .9 + u * 5. + ph * 9.) * u * .09; p.z += cos(t * .7 + u * 4. + ph * 17.) * u * .09; }
    float sp = t * .08 + ph * 6.; p.xz = rot2(p.xz, sp); n.xz = rot2(n.xz, sp);
  } else if (kind < 3.5) {     // turtle: the front flippers row, the back ones steer
    float k = t * (.8 + 20. / S) + ph * 9.;
    if (part > 1.5 && part < 2.5) { float l = abs(p.x) - .18; p.y += sin(k) * l * .8; p.z -= cos(k) * l * .3; n.x -= sign(p.x) * sin(k) * .8 * n.y; }
    if (part > 2.5) p.y += sin(k + 1.7) * (abs(p.x) - .1) * .35;
    if (part > .5 && part < 1.5) p.y += .012 * sin(t * .5 + ph * 4.);
  } else if (kind < 4.5) {     // paper bird: the wings turn on its back; it beats, then glides a while
    if (part > .5) { float gl = ss(-.4, .2, sin(t * .21 + ph * 21.)), a = mix(.18, .1 + .55 * sin(t * 3.3 + ph * 30.), gl) * sign(p.x);
      p.xy = rot2(p.xy, a); n.xy = rot2(n.xy, a); }
  } else if (kind > 7.5) {     // butterfly: quick beats of its wings, a flutter up and down
    if (part > .5) { float a = (.15 + 1.1 * abs(sin(t * 9. + ph * 30.))) * sign(p.x); p.xy = rot2(p.xy, a); n.xy = rot2(n.xy, a); }
  } else if (kind > 5.5) {     // trees and bushes: upright, turned any way, the crown sways a little
    float yw = aB.w * 2.; fw = vec3(sin(yw), 0., cos(yw)); rt = vec3(cos(yw), 0., -sin(yw)); up = vec3(0., 1., 0.);
    p.x += sin(t * .8 + ph * 20.) * .012 * p.y * p.y;
  } else {                      // puffer: it breathes, its little fins whirr, its tail wags
    float s = 1. + .04 * sin(t * .7 + ph * 8.);
    if (part < 1.5) p *= s;
    if (part > 1.5 && part < 2.5) p.y += sin(t * 11. + ph * 40.) * (abs(p.x) - .26) * .6;
    if (part > 2.5) p.x += sin(t * 3. + ph * 12.) * (-p.z - .29) * .6;
    float wb = .12 * sin(t * .6 + ph * 3.); rt = rt * cos(wb) + up * sin(wb); up = cross(fw, rt);
  }
  vec3 Ln = rt * n.x + up * n.y + fw * n.z;
#ifndef WIDE
  vec3 Lp = vec3(q.x, y, q.y) + (rt * p.x + up * p.y + fw * p.z) * S;
  vec3 w = uAt + uX * Lp.x + uY * Lp.y + uZ * Lp.z;
  vN = uX * Ln.x + uY * Ln.y + uZ * Ln.z; vDay = 1.;
#else
  // on the round world: the map's place q (metres along the ground from the lake's axis) becomes a direction from
  // the world's middle; the creature's own axes are turned to stand on the ground there
  vec3 o = (rt * p.x + up * p.y + fw * p.z) * S * fade;
  vec2 d2 = q / max(rho, 1e-3); float tq = rho / uMound.x;
  vec3 dW = uX * d2.x + uZ * d2.y, rad = uY * cos(tq) + dW * sin(tq), eR = dW * cos(tq) - uY * sin(tq), eP = uZ * d2.x - uX * d2.y;
  vec3 w = (uAt - uY * uSea.z) + rad * (groundAt(tq) + y) + eR * dot(o.xz, d2) + eP * dot(o.xz, vec2(-d2.y, d2.x)) + rad * o.y;
  vN = eR * dot(Ln.xz, d2) + eP * dot(Ln.xz, vec2(-d2.y, d2.x)) + rad * Ln.y;
  vDay = dot(rad, uSun);   // (how high the sun stands there: on the far side of the world it is night)
#endif
  vL = position; vWp = w; vK = vec3(aC.y, kind, part);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;

// ---------------------------------------------------------------- how they look
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec3 uY; uniform vec4 uSkyL;
in vec3 vL; in vec3 vWp; in vec3 vN; in vec3 vK; in float vDay;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN) * (gl_FrontFacing ? 1. : -1.), p = vL;
  float h = vK.x, kind = vK.y, part = vK.z, glow = 0., spec = .25, eye = 0.;
  // thin things (wings, fins, flukes, paper) let the sun through
  float thin = (kind > .5 && kind < 1.5) || (kind > 3.5 && kind < 4.5) || kind > 7.5 ? 1. : (kind < .5 && part > .5 && part < 2.5) || (kind > 2.5 && part > 1.5) ? .8 : 0.;
  // soft pastels: periwinkle, rose, mint, butter, lilac
  vec3 pal = h < .2 ? vec3(.22, .30, .62) : h < .4 ? vec3(.62, .26, .34) : h < .6 ? vec3(.20, .52, .40) : h < .8 ? vec3(.66, .46, .16) : vec3(.42, .28, .64);
  const vec3 CREAM = vec3(.66, .62, .56);
  vec3 alb = pal;
  if (kind < .5) {             // whale: a coloured back, a cream belly with long grooves, a dark eye
    float belly = ss(-.02, -.07, p.y);
    alb = mix(pal, CREAM * (.92 + .08 * sin(p.x * 160.)), belly);
    alb *= 1. - .1 * ss(.02, .06, p.y) * ss(.5, .7, sin(p.z * 70. + p.x * 40.) * sin(p.x * 90.));
    eye = ss(.026, .019, length(vec2(p.y + .025, p.z - .30))) * step(.11, abs(p.x));
    if (part > .5 && part < 2.5) alb = pal * .85;
    if (part > 2.5) { alb = vec3(.62, .68, .74); glow = .5; spec = .6; }
  } else if (kind < 1.5) {     // manta: a deep pastel back with pale freckles, a white belly
    float top = step(0., dot(n, uY)), fr = ss(.22, .14, length(fract(p.xz * vec2(13., 15.) + vec2(h * 7., .5 * floor(p.x * 13.))) - .5)) * ss(.1, .02, abs(p.x) - .02);
    alb = mix(CREAM, mix(pal * .8, CREAM, fr * .8), top);
    eye = ss(.016, .011, length(vec2(abs(p.x) - .075, p.z - .15))) * top * step(part, .5);
    if (part > 1.5) alb = pal * .6;
  } else if (kind < 2.5) {     // jellyfish: lit from inside, brighter at the rim; the ribbons paler, the streamers glow
    float r = length(p.xz);
    alb = mix(CREAM, pal * 1.2, .5 + .4 * ss(.1, .24, r)); glow = .35 + .35 * ss(.15, .25, r); spec = .7;
    if (part > .5) { alb = mix(pal, CREAM, .35); glow = .45; }
    if (part > 1.5) glow = .8;
  } else if (kind < 3.5) {     // turtle: a shell of soft plates edged with gold, a creamy speckled skin
    vec2 c = p.xz * vec2(9., 7.5); c.x += .5 * floor(c.y); vec2 f = fract(c) - .5;
    float edge = ss(.40, .48, max(abs(f.x) * .87 + abs(f.y) * .5, abs(f.y)));
    alb = mix(pal * (1.1 - .35 * length(f)), vec3(.78, .58, .22), .8 * edge * step(0., p.y));
    alb = mix(alb, CREAM, ss(.0, -.02, p.y));
    if (part > .5) { alb = vec3(.66, .58, .42) * (.85 + .15 * step(.6, texture(uMap, p.xz * 4.).g)); spec = .1; }
    eye = ss(.016, .011, length(vec2(abs(p.x) - .055, p.z - .44))) * step(.03, p.y) * step(.5, part) * step(part, 1.5);
  } else if (kind < 4.5) {     // paper bird: folded paper, its creases a little darker
    alb = mix(pal * 1.15, CREAM, .3) * (.94 + .06 * sin(p.x * 90. + p.z * 60.));
    spec = .05;
  } else if (kind > 7.5) {     // butterfly: bright pastel wings with a pale eye on each, a dark body; a little glow
    alb = part < .5 ? vec3(.1) : mix(pal * 1.5, CREAM * 1.2, ss(.07, .04, length(vec2(abs(p.x) - .3, p.z - .1)))); glow = .3; spec = .1;
  } else if (kind > 6.5) {     // bush: deep green, starred with small flowers
    vec2 f = fract(p.xz * 9. + p.y * 5.) - .5; float fl = ss(.2, .12, length(f)) * step(.3, fract(h * 7. + floor(p.x * 9.) * .37));
    alb = mix(vec3(.16, .40, .12) * (.8 + .4 * texture(uMap, p.xz * 3.).g), h < .5 ? vec3(.96, .55, .72) : vec3(.98, .86, .40), fl); spec = .1;
  } else if (kind > 5.5) {     // blossom tree: a brown trunk; a crown of blossom, rose, white or lilac, with a little green
    if (part < .5) { alb = vec3(.30, .21, .15); spec = .05; }
    else { vec3 bl = h < .45 ? vec3(.98, .64, .78) : h < .75 ? vec3(.97, .93, .92) : vec3(.80, .68, .96);
      alb = mix(bl, vec3(.30, .55, .20), .35 * ss(.55, .75, texture(uMap, p.xz * 2.3 + p.y).g)); spec = .15; }
  } else {                      // puffer: bright as a balloon, darker spots on its back, a white belly, big eyes, a round mouth
    vec2 dc = p.xz * 13. + vec2(.5 * floor(p.z * 13.), h * 5.);
    alb = mix(pal * 1.2, pal * .55, ss(.26, .18, length(fract(dc) - .5)) * ss(.02, .14, p.y));
    alb = mix(alb, CREAM, ss(-.05, -.16, p.y));
    if (part > .5) alb = mix(pal, CREAM, .3);
    vec2 e = vec2(abs(p.x) - .19, p.y - .1); eye = ss(.07, .062, length(vec2(e.x * .7, e.y) * 1.)) * step(.1, p.z);
    float pupil = ss(.04, .033, length(vec2(abs(p.x) - .175, p.y - .09))) * step(.1, p.z);
    alb = mix(alb, vec3(.8), eye); eye = pupil;
    alb = mix(alb, vec3(.6, .2, .25), ss(.035, .025, length(vec2(p.x, p.y + .06))) * step(.28, p.z));
    spec = .9;
  }
  alb = mix(alb, vec3(.03), eye);
  // the place's soft gold light: the sun wraps round, the sky fills, the lake and the sand light them from below
  float up = dot(n, uY), ndl = sat(dot(n, uSun) * .6 + .4);
  vec3 c = alb * (SUNC * (1.45 * ndl + .55 * thin * sat(-dot(n, uSun))) + uSkyL.rgb * (uSkyL.w * (.8 + .3 * up)) + vec3(.80, .76, .62) * (.5 * (.5 - .5 * up)) + vec3(.03, .035, .05));
  c += SUNC * (spec * pow(max(dot(n, normalize(uSun - rd)), 0.), 28.) + .3 * eye * step(.5, eye));
  c += (alb + vec3(1., .82, .5) * .25) * SUNC * (.35 * pow(sat(1. + dot(n, rd)), 3.));
  c += alb * glow;
  c = mix(c * vec3(.05, .07, .12) + alb * glow * .6, c, ss(-.12, .2, vDay));   // (at night: dark, only what glows)
  c = mix(c, vec3(.92, 1.02, 1.26), .55 * ss(2500., 18000., d) * ss(-.12, .2, vDay));   // far off, they fade into the pale air
  fragColor = fin(throughAir(c, rd));
}`;

// air: wampo.js's uniforms for the things in its air (the koi's); wide: { uMound, uBowl, uMid, uPondT, uPondB } for the
// set that covers the whole world (trees, bushes, floating animals round the camera)
export function createFlyers(air, wide) {
  const mesh = new THREE.Mesh(flyersGeometry(!!wide), worldMaterial({ vert: VERT, frag: FRAG, side: THREE.DoubleSide, uniforms: wide ? { ...air, ...wide } : air, defines: wide ? { WIDE: 1 } : {} }));
  mesh.frustumCulled = false; mesh.visible = false;
  return mesh;
}
