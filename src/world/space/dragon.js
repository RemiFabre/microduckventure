import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';

const LEN = 2400;        // the body, from the back of the head to the tail's end (m); the tail's plume goes on 170 m
const HEAD = 265;        // the head, from its back to the nose (m)
const SPEED = 125;       // metres a second along its way
const PASS = 900;        // seconds from the first whisker out of the cloud to the last hair into the other (some 8 rounds of the lake)
const GATHER = 7;        // seconds the cloud takes to gather before it, and to thin out after
const WAIT = [5, 9], FIRST = [0, 0.5];   // seconds between two passes; before the first one (it is always about)
const ROUND = 2150;      // the mean radius of its round over the lake (m)
const HIGH = 820;        // its mean height over the water (m); its two clouds hang about 700 m higher

// ---------------------------------------------------------------- the way it flies
// s = metres along the way. A wide round over the lake with a slow corkscrew on it (sideways and up and down a
// quarter turn apart, so that the pace stays even). The same sums are in way() below, for the game and the tests.
const WAY_GLSL = /* glsl */`
uniform vec4 uRun;   // where its head is on its way (m), where it leaves the first cloud, where it enters the last, which way round (1, -1)
uniform vec4 uWay;   // the angle it starts from, the radius of its round, the phase of its winding, its mean height
vec3 way(float s) {
  float a = uWay.x + uRun.w * s * .66 / uWay.y, m = .74 + .26 * sin(s * .0011 + uWay.z), k = s * .0050 + uWay.z - uTime * .05;
  float r = uWay.y + 185. * m * sin(k) + 300. * sin(s * .0008 + uWay.z * 2.);
  float e = ss(2700., 0., s - uRun.y) + ss(2700., 0., uRun.z - s);
  return vec3(cos(a) * r, uWay.w + 135. * m * cos(k) + 700. * e, sin(a) * r);
}
`;

// ---------------------------------------------------------------- its shape
// parts: 0 body, 1 head, 2 horn and claw, 3 hair, 4 eye, 5 ear, 6 leg, 7 whisker
const lerp = (a, b, t) => a + (b - a) * t;
const step01 = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const girth = (d) => (31 + 15 * step01(0, 520, d)) * (1 - 0.86 * Math.pow(step01(900, LEN + 250, d), 0.9)) * (d > LEN - 90 ? Math.sqrt(Math.max(0, (LEN - d) / 90)) : 1);

// the head as a distance field, in heads: z from the back (0) to the nose (1), y up, the same on both sides
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => { x = (x - cx) / rx; y = (y - cy) / ry; z = (z - cz) / rz; return (Math.hypot(x, y, z) - 1) * Math.min(rx, ry, rz); };
function cone(x, y, z, a, b, ra, rb) {   // a rounded cone from a to b
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
}
const EYE = [0.128, 0.112, 0.405], EYE_R = 0.080;
const SNUB = 0.82;       // the muzzle is this much shorter than headD's plain sums give
const snub = (z) => (z > 0.45 ? 0.45 + (z - 0.45) * SNUB : z), unsnub = (z) => (z > 0.45 ? 0.45 + (z - 0.45) / SNUB : z);
function headD(x, y, z) {
  x = Math.abs(x); z = unsnub(z);
  let d = cone(x, y, z, [0, -0.02, -0.2], [0, 0.01, 0.12], 0.118, 0.14);                     // the neck
  d = smin(d, ell(x, y, z, 0, 0.055, 0.23, 0.185, 0.165, 0.25), 0.1);                      // the skull
  d = smin(d, cone(x, y, z, [0.035, 0.03, 0.42], [0.03, 0.005, 0.84], 0.115, 0.072), 0.09);  // the muzzle
  d = smin(d, ell(x, y, z, 0.05, -0.005, 0.82, 0.075, 0.06, 0.12), 0.05);                  // its full lips
  d = smin(d, ell(x, y, z, 0, 0.055, 0.88, 0.07, 0.05, 0.08), 0.05);                       // the nose
  d = smin(d, ell(x, y, z, 0.052, 0.07, 0.90, 0.036, 0.032, 0.046), 0.03);                 // its wings
  d = smin(d, cone(x, y, z, [0.085, 0.215, 0.42], [0.150, 0.215, 0.25], 0.016, 0.030), 0.09); // the brow
  d = smin(d, ell(x, y, z, 0.125, -0.02, 0.30, 0.085, 0.09, 0.14), 0.07);                  // the cheek
  d = smax(d, -ell(x, y, z, 0.195, 0.108, 0.42, 0.065, 0.062, 0.095), 0.05);                 // the eye's hollow
  d = smax(d, -ell(x, y, z, 0.066, 0.083, 0.952, 0.017, 0.014, 0.03), 0.012);              // the nostrils
  let j = cone(x, y, z, [0.03, -0.095, 0.16], [0.022, -0.092, 0.79], 0.085, 0.044);          // the lower jaw
  j = smin(j, ell(x, y, z, 0, -0.105, 0.80, 0.05, 0.036, 0.05), 0.04);
  return smin(d, j, 0.018);
}
function* meshHead(add, cell) {   // the skin of headD, by surface nets, each corner then pulled onto the skin (a slice of the box at a time: see dragonGeometry)
  const lo = [-0.27, -0.24, -0.2], n = [Math.ceil(0.54 / cell), Math.ceil(0.52 / cell), Math.ceil(1.24 / cell)];
  const sx = n[0] + 1, sy = n[1] + 1, F = new Float32Array(sx * sy * (n[2] + 1)), id = new Int32Array(F.length).fill(-1), e = 0.004;
  const at = (i, j, k) => i + sx * (j + sy * k);
  for (let k = 0; k <= n[2]; k++) { for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) F[at(i, j, k)] = headD(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell); yield; }
  for (let k = 0; k < n[2]; k++) { yield; for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    let c = 0, X = 0, Y = 0, Z = 0;
    for (let q = 0; q < 8; q++) for (let ax = 0; ax < 3; ax++) {
      if (q & (1 << ax)) continue; const r = q | (1 << ax);
      const a = F[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))], b = F[at(i + (r & 1), j + (r >> 1 & 1), k + (r >> 2))];
      if (a < 0 === b < 0) continue;
      const t = a / (a - b); X += (q & 1) + (ax === 0 ? t : 0); Y += (q >> 1 & 1) + (ax === 1 ? t : 0); Z += (q >> 2) + (ax === 2 ? t : 0); c++;
    }
    if (!c) continue;
    let x = lo[0] + (i + X / c) * cell, y = lo[1] + (j + Y / c) * cell, z = lo[2] + (k + Z / c) * cell, gx, gy, gz;
    for (let it = 0; it < 3; it++) {
      gx = headD(x + e, y, z) - headD(x - e, y, z); gy = headD(x, y + e, z) - headD(x, y - e, z); gz = headD(x, y, z + e) - headD(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (it < 2) { const h = Math.max(-cell * 0.5, Math.min(cell * 0.5, headD(x, y, z))); x -= gx * h; y -= gy * h; z -= gz * h; }
    }
    id[at(i, j, k)] = add.v(x * HEAD, y * HEAD, z * HEAD, gx, gy, gz, 1, 0, 0, 0, 0);
  } }
  const quad = (a, b, c, d) => { if (a >= 0 && b >= 0 && c >= 0 && d >= 0) add.i.push(a, b, c, a, c, d); };
  for (let k = 1; k < n[2]; k++) for (let j = 1; j < n[1]; j++) for (let i = 1; i < n[0]; i++) {
    const s = F[at(i, j, k)] < 0;
    if (s !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]);
    if (s !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i - 1, j, k)]);
    if (s !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]);
  }
}

function* dragonGeometry() {
  const P = [], N = [], K = [], A = [], I = [], V3 = THREE.Vector3;
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }, rs = () => rnd() * 2 - 1;
  // a corner: its place, its normal, its part, how far along its part (0..1), across it (-1..1), a phase, how far it sways (m)
  const v = (x, y, z, nx, ny, nz, part, along, across, ph, sway) => { P.push(x, y, z); N.push(nx, ny, nz); K.push(part, along, across, ph); A.push(sway); return P.length / 3 - 1; };
  const add = { v, i: I };

  // the body
  { const NZ = 150, NA = 16; let prev = -1;
    for (let i = 0; i <= NZ; i++) {
      const d = LEN * Math.pow(i / NZ, 0.96) - 6, r = girth(Math.max(0, d)), first = P.length / 3;
      for (let j = 0; j <= NA; j++) { const a = 2 * Math.PI * j / NA - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), k = s < -0.55 ? 0.94 : 1;   // the belly a little flat
        v(c * r * 0.93, s * r * 1.05 * k, -d, c, s, 0, 0, Math.max(0, d) / LEN, Math.abs(j / NA * 2 - 1), 0, 0); }   // across: 1 under the belly, 0 along the back
      if (prev >= 0) for (let j = 0; j < NA; j++) I.push(prev + j, first + j, prev + j + 1, prev + j + 1, first + j, first + j + 1);
      prev = first;
    } }
  yield; yield* meshHead(add, 0.031);

  // a round limb through points, its radius at each; the last radius may be 0
  function tube(pts, rad, sides, segs, part, o = {}) {
    const cv = new THREE.CatmullRomCurve3(pts.map((p) => new V3(...p))), p = new V3(), t = new V3(), n = new V3(0.3, 1, 0.1), b = new V3(); let prev = -1;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs; cv.getPoint(u, p); cv.getTangent(u, t); b.crossVectors(t, n).normalize(); n.crossVectors(b, t).normalize();
      const f = u * (rad.length - 1), k = Math.min(rad.length - 2, Math.floor(f)), r = lerp(rad[k], rad[k + 1], f - k), first = P.length / 3;
      for (let j = 0; j <= sides; j++) { const a = 2 * Math.PI * j / sides, c = Math.cos(a), s = Math.sin(a);
        v(p.x + (n.x * c + b.x * s) * r, p.y + (n.y * c + b.y * s) * r, p.z + (n.z * c + b.z * s) * r, n.x * c + b.x * s, n.y * c + b.y * s, n.z * c + b.z * s, part, o.al ? lerp(o.al[0], o.al[1], u) : u, j / sides, o.ph || 0, (o.sway || 0) * u * u); }
      if (prev >= 0) for (let j = 0; j < sides; j++) I.push(prev + j, first + j, prev + j + 1, prev + j + 1, first + j, first + j + 1);
      prev = first;
    }
  }
  // a lock of hair: a leaf that starts at p along dir, then lies back along the body; w = half its width.
  // Its normals point away from the body all along: hair lit as one soft mass, not as cards.
  function lock(p, dir, len, w, back, sway, segs = 6) {
    const o = new V3(...p), u = new V3(...dir).normalize(), n = new V3(p[0] * 0.8, p[1] + 10, 0).addScaledVector(u, 20).normalize(), ph = rnd() * 6.283, c = new V3(), pr = o.clone(), t = new V3(), s = new V3(); let prev = -1;
    const curl = rs() * 0.16;
    for (let i = 0; i <= segs; i++) {
      const f = i / segs, rise = len * (1 - back) * (f - 0.42 * f * f);
      c.copy(o).addScaledVector(u, rise); c.z -= len * back * f * (0.45 + 0.55 * f); c.x += curl * len * f * f; c.y += 0.10 * len * f * f * f;
      if (i) t.subVectors(c, pr).normalize(); else t.copy(u).setZ(u.z - back).normalize(); pr.copy(c);
      s.crossVectors(t, n).normalize(); s.crossVectors(s, t).lerp(new V3().crossVectors(t, n).normalize(), 0.35).normalize();   // half on edge: it shows from the side and from above
      const h = w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * f)), 0.8) * (i === segs ? 0 : 1), first = P.length / 3;
      for (const e of [-1, 1]) v(c.x + s.x * h * e, c.y + s.y * h * e, c.z + s.z * h * e, n.x, n.y, n.z, 3, f, e, ph, sway * f * f);
      if (prev >= 0) I.push(prev, prev + 1, first, first, prev + 1, first + 1);
      prev = first;
    }
  }
  // the mane: a crest all along the back, long at the neck, low on the back, longer again towards the tail
  for (let d = -30, nl = 0; d < LEN - 60; d += lerp(8.5, 15, step01(0, 900, d))) {
    if (++nl % 24 === 0) yield;
    const r = girth(Math.max(0, d)), k = step01(700, 40, d), tail = step01(1300, 2100, d), lean = rs() * lerp(0.42, 0.95, k);
    const len = lerp(112, 180, k) * (1 - 0.38 * tail) * (0.8 + 0.4 * rnd());
    lock([Math.sin(lean) * r * 0.86, Math.cos(lean) * r * 0.92, -d], [Math.sin(lean), Math.cos(lean), 0.12], len, lerp(9.5, 14, k) * (1 - 0.3 * tail), 0.70, 9 + 6 * k);
  }
  yield;
  // the ruff behind the cheeks and under the jaw
  for (let i = 0; i < 54; i++) { const a = (i / 54) * 2 * Math.PI, c = Math.sin(a), s = Math.cos(a), r = 37 + 6 * rnd(), under = step01(-0.2, -1, s);
    lock([c * r * 0.98, s * r + 2, 28 - 40 * rnd() - 18 * under], [c, s, -0.1], lerp(165, 105, under) * (0.8 + 0.4 * rnd()), 13, 0.76, 10); }
  yield;
  // the tail's plume
  for (let i = 0; i < 40; i++) { const a = i * 2.4, q = Math.sqrt(i / 40), z = -(LEN - 150 + 130 * rnd());
    lock([Math.cos(a) * 4, Math.sin(a) * 5, z], [Math.cos(a) * (0.2 + 0.6 * q), Math.sin(a) * (0.2 + 0.6 * q) + 0.05, -1], 160 + 110 * rnd(), 13, 0.88 - 0.08 * q, 11, 7); }
  const H = (x, y, z) => [x * HEAD, y * HEAD, snub(z) * HEAD];
  for (const s of [-1, 1]) {
    yield;
    // horns: two smooth curves of pale gold, swept back, their tips turned up
    tube([H(s * 0.085, 0.17, 0.24), H(s * 0.14, 0.31, 0.12), H(s * 0.215, 0.37, -0.10), H(s * 0.235, 0.42, -0.34), H(s * 0.19, 0.53, -0.52)], [10.5, 9.5, 7.5, 5, 0.3], 8, 16, 2);
    // ears: long soft leaves
    { const o = new V3(...H(s * 0.165, 0.135, 0.17)), d = new V3(s * 0.62, 0.42, -0.68).normalize(), up = new V3(s * 0.75, 0.05, 0.62), w = new V3().crossVectors(d, up).normalize(), n = new V3().crossVectors(w, d).normalize(); let prev = -1;
      for (let i = 0; i <= 8; i++) { const f = i / 8, wd = 25 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.14 + 0.86 * f)), 0.85), first = P.length / 3;
        for (let j = -2; j <= 2; j++) { const g = j / 2, cup = 9 * g * g * (1 - f * 0.6); v(o.x + d.x * 104 * f + w.x * wd * g + n.x * cup, o.y + d.y * 104 * f + w.y * wd * g + n.y * cup - 14 * f * f, o.z + d.z * 104 * f + w.z * wd * g + n.z * cup, n.x - w.x * g * 0.5, n.y - w.y * g * 0.5, n.z - w.z * g * 0.5, 5, f, g, s, 5 * f * f); }
        if (prev >= 0) for (let j = 0; j < 4; j++) I.push(prev + j, first + j, prev + j + 1, prev + j + 1, first + j, first + j + 1);
        prev = first; } }
    // eyes: balls; the shader paints them and closes their lids. The normal is the ball's own
    { const o = new V3(...H(s * EYE[0], EYE[1], EYE[2])), R = EYE_R * HEAD; let prev = -1;
      for (let i = 0; i <= 12; i++) { const first = P.length / 3; for (let j = 0; j <= 16; j++) { const t = Math.PI * i / 12, a = 2 * Math.PI * j / 16, nx = Math.sin(t) * Math.cos(a), ny = Math.cos(t), nz = Math.sin(t) * Math.sin(a);
        v(o.x + nx * R, o.y + ny * R, o.z + nz * R, nx, ny, nz, 4, 0, s, 0, 0); }
        if (prev >= 0) for (let j = 0; j < 16; j++) I.push(prev + j, first + j, prev + j + 1, prev + j + 1, first + j, first + j + 1); prev = first; } }
    // eyebrows, a tuft at the jaw, the beard
    for (let i = 0; i < 4; i++) lock(H(s * (0.105 + 0.02 * i), 0.222 - 0.004 * i, 0.40 - 0.05 * i), [s * 0.45, 1, 0.1], 58 + 18 * i, 6, 0.58, 5);
    for (let i = 0; i < 6; i++) lock(H(s * (0.13 + 0.01 * i), -0.10 + 0.02 * i, 0.27 - 0.02 * i), [s * 0.8, -0.35 + 0.1 * i, -0.2], 92 + 14 * i, 10, 0.78, 7);
    for (let i = 0; i < 4; i++) lock(H(s * 0.012 * (i + 0.5), -0.135, 0.77 - 0.045 * i), [s * 0.15, -1, -0.1], 66 - 6 * i, 7, 0.52, 7);
    // whiskers: from beside the nose, out, then far back along the body
    tube([H(s * 0.085, -0.005, 0.88), H(s * 0.20, -0.045, 0.93), [s * 92, -8, 178], [s * 100, 2, 60], [s * 88, -26, -110], [s * 78, 4, -330], [s * 92, -30, -560]], [2.7, 2.5, 2.3, 2, 1.7, 1.2, 0.4], 5, 48, 7, { sway: 38, ph: s });
    // four short legs, folded, that paddle a little; soft paws, four toes
    for (const [z, k, ph] of [[-330, 1, 0], [-1130, 0.92, 2]]) {
      const r = girth(-z), q = (x, y, dz) => [s * x * k + s * (r - 44) * 0.8, y * k, z + dz * k], o = { ph: ph + s * 0.9 };
      const hip = [s * r * 0.30, -r * 0.12, z + 6];
      tube([hip, q(58, -36, -26), q(68, -58, -76)], [24, 19, 11], 9, 7, 6, { ...o, al: [0, 0.5], sway: 3 });
      tube([q(68, -58, -76), q(77, -78, -48), q(82, -87, -8)], [11, 10.5, 8.5], 8, 6, 6, { ...o, al: [0.5, 0.9] });
      tube([q(82, -86, -14), q(83, -89, 4), q(84, -91, 18)], [8, 13, 5], 8, 4, 6, { ...o, al: [0.9, 1] });
      for (const [tx, tz] of [[-15, 26], [-3, 33], [10, 30], [0, -24]]) {
        const bz = tz > 0 ? 8 : -4, e = Math.sign(tz);
        tube([q(84 + tx * 0.5, -89, bz), q(84 + tx, -88, bz + tz * 0.65), q(84 + tx * 1.2, -96, bz + tz)], [6, 5.4, 4.2], 6, 4, 6, { ...o, al: [0.95, 1] });
        tube([q(84 + tx * 1.2, -96, bz + tz), q(84 + tx * 1.28, -102, bz + tz + 7 * e), q(84 + tx * 1.3, -110, bz + tz + 8 * e)], [4, 2.8, 0.2], 5, 3, 2, o);
      }
      for (let i = 0; i < 10; i++) lock(q(66 + 4 * rs(), -44 - 4 * i, -66 - 2 * i), [s * 0.5, -0.35 + 0.11 * i, -0.8], (88 + 34 * rnd()) * k, 10, 0.8, 8);
    }
  }
  yield;
  const g = new THREE.BufferGeometry(), nv = P.length / 3, n8 = new Int8Array(nv * 4);
  for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) n8[i * 4 + j] = Math.round(127 * Math.max(-1, Math.min(1, N[i * 3 + j])));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(n8, 4, true));
  g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(K), 4)); g.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(A), 1));
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
  g.boundingSphere = new THREE.Sphere(new V3(), 1e12);
  return g;
}

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${WAY_GLSL}
in vec4 aK; in float aSway;
uniform vec3 uAt, uX, uY, uZ;
out vec3 vL; out vec3 vWp; out vec3 vN; out vec4 vK; out vec2 vS;
vec3 turn(vec3 a) { return uX * a.x + uY * a.y + uZ * a.z; }
void main() {
  vec3 p = position;
  // hair and whiskers stream, the legs paddle slowly, the chest breathes
  float w = p.z * .021 + uTime * 2.1 + aK.w;
  p.x += aSway * sin(w); p.y += aSway * .7 * cos(w * .83 + 1.);
  if (aK.x < .5) p.xy *= 1. + .02 * sin(uTime * 1.3 + p.z * .006);
  if (aK.x == 6. || aK.x == 2. && p.z < -200.) p.yz += vec2(6., 13.) * sin(uTime * .8 + aK.w) * ss(-30., -90., p.y);
  float s = uRun.x + min(p.z, 0.);
  vec3 c = way(s), T = normalize(way(s + 8.) - way(s - 8.)), S = normalize(cross(vec3(0., 1., 0.), T)), N = cross(T, S);
  vec3 q = uAt + turn(c + S * p.x + N * p.y + T * max(p.z, 0.));
  vL = p; vWp = q; vK = aK; vS = vec2(uRun.x + p.z, normal.y);
  vN = turn(S * normal.x + N * normal.y + T * normal.z);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * q, 1.);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec3 uY; uniform vec4 uSkyL; uniform vec4 uRun;
in vec3 vL; in vec3 vWp; in vec3 vN; in vec4 vK; in vec2 vS;
const float HD = ${HEAD.toFixed(1)};
// the dawn, from its first rose (0) through apricot to pale gold (1); lilac towards the tail
vec3 dawn(float t, float tail) {
  vec3 a = mix(vec3(.86, .20, .30), vec3(.48, .30, .80), tail), b = mix(vec3(1., .46, .30), vec3(.86, .46, .78), tail), c = mix(vec3(1., .80, .52), vec3(1., .74, .74), tail);
  return t < .5 ? mix(a, b, t * 2.) : mix(b, c, t * 2. - 1.);
}
// rows of round scales, one to a unit of g, their tips towards +y: x = 0 at a scale's root, 1 at its tip; y = its edge
vec2 scales(vec2 g) {
  float row = floor(g.y), x = fract(g.x + .5 * mod(row, 2.)) - .5, y = g.y - row, cut = 1. - 2. * x * x;
  return vec2((y < cut ? y + .5 : y - .5) / 1.5, ss(.20, .04, abs(y - cut + .06)));
}
void main() {
  // the two clouds: nothing of it shows before it has left the first, nor once it is in the last
  float al = min(vS.x - uRun.y, uRun.z - vS.x) / 260.;
  if (al <= 0.) discard;
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), p = vL;
  al = al >= 1. ? 1. : ss(0., 1., al * 1.6 - .6 * texture(uMap, vec2(p.z * .004, p.y * .006 + p.x * .003)).b);
  int part = int(vK.x + .5);
  float back = sat(-p.z / ${LEN.toFixed(1)}), gloss = 0., thin = 0., px = fwidth(p.z) + fwidth(p.y);
  vec3 pearl = vec3(.96, .92, .90), gold = vec3(.93, .70, .36), alb = pearl;
  if (part == 0) {
    // scales in rows, each edged in pale gold; broad plates under the belly; a rosy back
    float up = 1. - vK.z, belly = ss(.71, .75, vK.z);
    vec2 sc = scales(vec2(vK.z * 13., -p.z / 17.)); float near = ss(9., 2., px);
    float pl = abs(fract(p.z / 26.) - .5) * 2.;
    alb = mix(pearl, dawn(.42, back), .62 * ss(.45, .95, up));
    alb = mix(alb, mix(vec3(.80, .72, .95), alb, .45), .50 * ss(.30, .62, up) * ss(.95, .6, up));   // a lilac shade on the flanks
    alb = mix(alb, alb * (.80 + .32 * sc.x), near * (1. - belly)); alb = mix(alb, gold, sc.y * .60 * near * (1. - belly));
    alb = mix(alb, mix(vec3(.97, .86, .66), gold, ss(.72, .95, pl) * .8 * ss(14., 3., px)), belly);
    n = normalize(n + uY * ((sc.x - .5) * .35 * near * (1. - belly)));
    gloss = .5;
  } else if (part == 1) {
    vec3 h = vec3(abs(p.x), p.yz) / HD; if (h.z > .45) h.z = .45 + (h.z - .45) / ${SNUB};
    alb = mix(pearl, dawn(.45, 0.), .72 * ss(.06, .20, h.y) * ss(.98, .40, h.z));      // a rosy brow
    { vec2 g = vec2(p.x / 9., -p.z / 10.); float row = floor(g.y), fx = fract(g.x + .5 * mod(row, 2.)) - .5, e = abs(g.y - row - 1. + 2. * fx * fx + .08);
      alb = mix(alb, gold, .55 * ss(.24, .05, e) * ss(5., 1.5, px) * ss(.02, .10, h.y) * ss(.70, .50, h.z)); }                 // small scales over the brow
    alb = mix(alb, vec3(.99, .84, .60), ss(-.07, -.12, h.y));                                // a pale gold throat
    alb = mix(alb, vec3(.95, .52, .48), .55 * ss(.10, .02, length((h - vec3(.17, .0, .36)) * vec3(.6, 1., 1.))));   // a blush on the cheek
    alb = mix(alb, vec3(.80, .42, .44), .75 * ss(.86, .95, h.z) * ss(.03, .075, h.y));     // the nose
    // the mouth: one line, turned up at its end
    float my = -.058 + .012 * sin((h.z - .45) * 9.) + .085 * ss(.50, .30, h.z);
    float line = ss(.0085, .003, abs(h.y - my)) * ss(.31, .35, h.z) * ss(-.92, -.5, vS.y);
    alb = mix(alb, vec3(.36, .12, .16), line * .85);
    alb = mix(alb, vec3(.18, .07, .09), ss(.034, .016, length((h - vec3(.066, .083, .94)) * vec3(1., 1.2, .8))));   // the nostrils
    alb = mix(alb, vec3(.42, .22, .32), .55 * ss(.105, .078, length(h - vec3(.135, .112, .405))));                  // a soft shade round the eye
    gloss = .4;
  } else if (part == 2) {
    alb = mix(vec3(1., .80, .44), vec3(1., .93, .74), vK.y) * (.95 + .05 * sin(vK.y * 90.)); gloss = 1.;
  } else if (part == 3) {
    alb = dawn(sat(vK.y * .95 + .10 * sin(vK.w * 5.)), ss(.10, .95, back));
    alb *= .84 + .16 * sin(vK.z * 7. + vK.w * 9.) + .10 * sin(vK.z * 17. + vK.y * 5.);
    alb *= mix(.62, 1., ss(.0, .35, vK.y)); thin = .75;
  } else if (part == 4) {
    // the ball's own direction: out to its side, up, forward
    vec3 e = normalize(vec3(p.x - vK.z * ${(EYE[0] * HEAD).toFixed(3)}, p.y - ${(EYE[1] * HEAD).toFixed(3)}, p.z - ${(EYE[2] * HEAD).toFixed(3)})); e.x *= vK.z;
    float shut = ss(.985, 1., sin(uTime * .9 + 1.)), look = acos(clamp(dot(e, normalize(vec3(.78, .02, .62))), -1., 1.)), t = dot(e, normalize(vec3(-.62, 0., .78)));
    float lid = e.y - mix(.87 - t * t * (t < 0. ? .46 : .10), -.55, shut), low = -.70 + .30 * t * t - e.y;   // lids that arch: a kind eye
    alb = mix(vec3(.97, .93, .90), mix(vec3(.30, .13, .09), vec3(.035, .02, .03), ss(.86, .50, look)), ss(1.36, 1.26, look));
    gloss = 3.;
    float skin = max(ss(-.02, .02, lid), ss(-.02, .02, low));
    alb = mix(alb, mix(pearl, vec3(.88, .52, .52), .55), skin); gloss *= 1. - skin;
    alb = mix(alb, vec3(.12, .04, .07), ss(.09, .03, abs(lid)));                                                       // the lashes' line
    alb += (1. - skin) * vec3(1.6) * (ss(.20, .13, length(e - normalize(vec3(.70, .34, .66)))) + .5 * ss(.11, .06, length(e - normalize(vec3(.86, -.24, .48)))));                       // a light in its eye
  } else if (part == 5) {
    alb = mix(vec3(.95, .55, .52), pearl, ss(.45, .95, abs(vK.z))); thin = .5;
  } else if (part == 6) {
    alb = mix(mix(pearl, dawn(.45, back), .30 * ss(.5, .0, vK.y)), vec3(.99, .84, .60), ss(.45, 1., vK.y)); gloss = .3;
    vec2 sc = scales(vec2(vK.z * 8., vK.y * 13. + vK.w)); float near = ss(5., 1., px) * ss(.95, .6, vK.y);
    alb = mix(alb * mix(1., .84 + .26 * sc.x, near), gold, sc.y * .45 * near);
  } else { alb = mix(gold, vec3(1., .62, .50), vK.y); thin = .5; }
  if (part == 5 && dot(n, rd) > 0.) n = -n;
  // the sun, the sky, and the lake's light from below; hair lets the sun through; pearl shifts with the way it is seen
  float nu = dot(n, uY), nl = dot(n, uSun), ndl = mix(sat(nl * .8 + .2), .55 + .35 * nl, thin), rim = pow(sat(1. + dot(n, rd)), 3.);
  vec3 c = alb * (SUNC * 1.22 * ndl + uSkyL.rgb * (uSkyL.w * (.9 + .4 * nu)) + vec3(.62, .68, .64) * (.62 * sat(.5 - .5 * nu)) + vec3(.33, .29, .29));
  c += alb * SUNC * thin * .35 * pow(sat(dot(rd, uSun) * .5 + .5), 3.);
  c += SUNC * (.22 * gloss * pow(max(dot(n, normalize(uSun - rd)), 0.), 36.));
  if (part < 2) c += (.5 + .5 * cos(vec3(0., 2.1, 4.2) + rim * 5. + p.z * .012)) * (.30 * rim);
  c = mix(c, vec3(.80, .88, 1.02), .45 * (1. - exp(-d / 9000.)));                        // the air between
  fragColor = vec4(fin(throughAir(c, rd)).rgb, 1.) * al;
}`;

// ---------------------------------------------------------------- the two banks of cloud it comes out of and goes into
const PUFFS = 40;
function puffGeometry() {
  const n = PUFFS * 2, pos = new Float32Array(n * 12), at = new Float32Array(n * 16), idx = new Uint16Array(n * 6);
  let seed = 5; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < n; k++) {
    const a = rnd() * 6.283, q = Math.sqrt(rnd()), o = [Math.cos(a) * q * 360, (rnd() - 0.45) * 150 * (1.3 - q), Math.sin(a) * q * 360, (k < PUFFS ? 1 : -1) * (120 + 170 * rnd() * (1.25 - q))];   // w: its size; its sign: which bank
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((c, i) => { pos.set([c[0], c[1], rnd()], k * 12 + i * 3); at.set(o, k * 16 + i * 4); });
    idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aAt', new THREE.BufferAttribute(at, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  return g;
}
const PUFF_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${WAY_GLSL}
in vec4 aAt;
uniform vec3 uAt, uX, uY, uZ; uniform vec2 uBank;
out vec3 vU; out vec3 vWp; out float vA; out float vH;
void main() {
  float on = aAt.w > 0. ? uBank.x : uBank.y, sz = abs(aAt.w);
  vec3 c = way(aAt.w > 0. ? uRun.y + 150. : uRun.z - 150.) + aAt.xyz * (.75 + .25 * on);
  c = uAt + uX * c.x + uY * c.y + uZ * c.z;
  float d = length(c); vec3 f = c / max(d, 1.), r = normalize(cross(f, uY)), u = cross(r, f);
  sz *= .7 + .3 * on;
  vec3 w = c + (r * position.x + u * position.y * .72) * sz;
  vU = vec3(position.xy, aAt.x * .013 + aAt.z * .007); vWp = w; vA = on * ss(60., 420., d); vH = aAt.y / 130. + position.y * .5;
  gl_Position = on < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;
const PUFF_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec3 vU; in vec3 vWp; in float vA; in float vH;
void main() {
  float q = length(vU.xy);
  if (q >= 1.) discard;
  float b = texture(uMap, vU.xy * .23 + vU.z + uTime * .002).b * .65 + texture(uMap, vU.xy * .61 - vU.z).b * .35;
  float al = ss(.12, .75, (1. - q) * 1.15 + (b - .5) * 1.2) * ss(1., .72, q) * .97 * vA;
  if (al < .004) discard;
  vec3 c = mix(vec3(.98, .92, 1.02), vec3(1.55, 1.46, 1.38), sat(.45 + .5 * vH + (b - .5) * .9));
  fragColor = vec4(fin(throughAir(c, normalize(vWp))).rgb, 1.) * al;
}`;

// air: the uniforms of what flies over the lake (wampo.js): the lake's middle from the camera, its axes, the sky's light
export function createDragon(air) {
  const uRun = { value: new THREE.Vector4(0, 0, 1, 1) }, uWay = { value: new THREE.Vector4(0, ROUND, 0, HIGH) }, uBank = { value: new THREE.Vector2() };
  const u = { ...air, uRun, uWay, uBank };
  const soft = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, side: THREE.DoubleSide };
  // until its mesh is made (make, below), a stand-in of the same kind: one empty triangle (the same program, warmed alike)
  const g0 = new THREE.BufferGeometry();
  g0.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); g0.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(12), 4, true));
  g0.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(12), 4)); g0.setAttribute('aSway', new THREE.BufferAttribute(new Float32Array(3), 1));
  g0.setIndex(new THREE.BufferAttribute(new Uint16Array(3), 1)); g0.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  const mesh = new THREE.Mesh(g0, worldMaterial({ vert: VERT, frag: FRAG, uniforms: u, ...soft }));
  const puffs = new THREE.Mesh(puffGeometry(), worldMaterial({ vert: PUFF_VERT, frag: PUFF_FRAG, uniforms: u, ...soft, depthWrite: false }));
  mesh.name = 'wampo dragon'; puffs.name = 'wampo dragon clouds'; mesh.renderOrder = 3; puffs.renderOrder = 4;
  for (const o of [mesh, puffs]) o.frustumCulled = false;
  mesh.visible = false; mesh.add(puffs);
  const between = (r) => r[0] + (r[1] - r[0]) * Math.random();
  const state = { on: false, t: 0, len: 0, wait: between(FIRST), passes: 0, buildMs: 0, tris: 0, head: 0, made: false };
  // the mesh, made over the frames that follow the lake's (budget: milliseconds this frame; Infinity: all of it now)
  const gen = dragonGeometry();
  function make(budget) {
    const t0 = performance.now();
    for (;;) {
      const r = gen.next();
      if (r.done) { const g = r.value, dr = mesh.geometry.drawRange; g.setDrawRange(dr.start, dr.count); mesh.geometry = g; g0.dispose(); state.made = true; state.tris = g.index.count / 3; break; }
      if (performance.now() - t0 > budget) break;
    }
    state.buildMs += performance.now() - t0;
  }
  const whole = LEN + HEAD + 170;
  let warm = 2;
  function start(len, from) {
    const way = SPEED * len - whole;   // between the two clouds
    state.on = true; state.t = from; state.len = len; state.passes++;
    uWay.value.set(Math.random() * 6.283, ROUND, Math.random() * 6.283, HIGH);
    uRun.value.set(0, 0, Math.max(way, 1000), Math.random() < 0.5 ? 1 : -1);
  }
  function update(dt, time, alt) {
    if (!state.made) { make(alt < 30e3 ? 6 : 3); if (!state.made) { mesh.visible = false; return; } }   // (it waits for its mesh: at most a second, the lake's first visit only)
    if (alt > 30e3) { mesh.visible = false; return; }
    if (!state.on) {
      // the first frames near the lake: its shaders are made ready, nothing is drawn
      if (warm) { warm--; mesh.visible = warm > 0; mesh.geometry.setDrawRange(0, warm ? 0 : Infinity); puffs.geometry.setDrawRange(0, warm ? 0 : Infinity); }
      if ((state.wait -= dt) > 0) return;
      start(PASS, -GATHER);
    }
    if (warm) { warm = 0; mesh.geometry.setDrawRange(0, Infinity); puffs.geometry.setDrawRange(0, Infinity); }
    state.t += dt;
    const t = state.t, T = state.len, ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
    if (t > T + GATHER) { state.on = false; state.wait = between(WAIT); mesh.visible = false; return; }
    mesh.visible = true;
    state.head = uRun.value.x = SPEED * t - HEAD;
    uBank.value.set(ease((t + GATHER) / GATHER) * ease((whole / SPEED + GATHER - t) / GATHER), ease((t - (T - whole / SPEED - GATHER)) / GATHER) * ease((T + GATHER - t) / GATHER));
    puffs.visible = uBank.value.x + uBank.value.y > 0.004;
  }
  // tests: it shows at once, all of it already out, and flies for that many seconds more. With from, a pass that is
  // seconds long in all, started that far into it (-7 = its first cloud gathers)
  function force(seconds = PASS, from) { if (!state.made) make(Infinity); if (from === undefined) start(30 + seconds, 30); else start(seconds, from); }
  // where a point of it is, back metres behind the back of its head, in the lake's axes (x, up, z; metres): the same sums as way()
  function place(back = 0, time = 0, out = new THREE.Vector3()) {
    const s = uRun.value.x - back, w = uWay.value, R = uRun.value, a = w.x + R.w * s * 0.66 / w.y, m = 0.74 + 0.26 * Math.sin(s * 0.0011 + w.z), k = s * 0.0050 + w.z - time * 0.05;
    const r = w.y + 185 * m * Math.sin(k) + 300 * Math.sin(s * 0.0008 + w.z * 2), e = 2 - step01(0, 2700, s - R.y) - step01(0, 2700, R.z - s);
    return out.set(Math.cos(a) * r, w.w + 135 * m * Math.cos(k) + 700 * e, Math.sin(a) * r);
  }
  return { mesh, puffs, update, force, place, state, uRun, uWay };
}
