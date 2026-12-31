import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';
import { radiusAt } from './surface.js';
import { makeMesher, meshTop } from './dog.js';

const { sqrt, min, max, abs, hypot, sin, cos, exp, atan2, PI } = Math;
const sst = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const mix3 = (a, b, t) => { a[0] += (b[0] - a[0]) * t; a[1] += (b[1] - a[1]) * t; a[2] += (b[2] - a[2]) * t; };

// ---------------------------------------------------------------- shapes
// A frame: a place and three axes, to build a head or a paw in its own coordinates (yaw, then pitch, then roll)
const ID = { o: [0, 0, 0], m: [1, 0, 0, 0, 1, 0, 0, 0, 1] };   // m: the axes x, y, z one after the other
function frame(o, yaw = 0, pitch = 0, roll = 0) {
  const cy = cos(yaw), sy = sin(yaw), cp = cos(pitch), sp = sin(pitch), cr = cos(roll), sr = sin(roll);
  const z = [sy * cp, sp, cy * cp], x0 = [cy, 0, -sy], y0 = [z[1] * x0[2] - z[2] * x0[1], z[2] * x0[0] - z[0] * x0[2], z[0] * x0[1] - z[1] * x0[0]];
  const x = x0.map((v, i) => v * cr + y0[i] * sr), y = y0.map((v, i) => v * cr - x0[i] * sr);
  return { o, m: [...x, ...y, ...z] };
}
const out = (f, p) => [0, 1, 2].map((i) => f.o[i] + f.m[i] * p[0] + f.m[3 + i] * p[1] + f.m[6 + i] * p[2]);
const into = (f, x, y, z, q) => { const a = x - f.o[0], b = y - f.o[1], c = z - f.o[2], m = f.m; q[0] = a * m[0] + b * m[1] + c * m[2]; q[1] = a * m[3] + b * m[4] + c * m[5]; q[2] = a * m[6] + b * m[7] + c * m[8]; return q; };
const turn = (A, B) => { const m = []; for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) m.push(A.m[i] * B.m[3 * k] + A.m[3 + i] * B.m[3 * k + 1] + A.m[6 + i] * B.m[3 * k + 2]); return m; };

// A shape: soft blobs added one after the other (k: over what distance each melts into what is there), or cut out.
// ball(c, r, k, turn, cut, own): a stretched ball (own: its relief, how far its skin stands out at a place); limb(a, b, ra, rb, k): a tapered limb; `at` sets the frame they are given in.
function sculpt() {
  const S = []; let f = ID;
  const push = (o) => { S.push(o); return o; };
  const B = {
    at(g) { f = g || ID; },
    ball(c, r, k = 0.09, t = null, cut = false, own = null) { const m = t ? turn(f, t) : f.m; push({ e: true, cut, own, k, c: out(f, c), R: max(...r), r, m }); },
    limb(a, b, ra, rb, k = 0.09) { const p = out(f, a), q = out(f, b), d = q.map((v, i) => v - p[i]); push({ e: false, cut: false, own: null, k, c: p.map((v, i) => v + d[i] / 2), R: hypot(...d) / 2 + max(ra, rb), p, d, dd: d[0] * d[0] + d[1] * d[1] + d[2] * d[2], ra, rb }); },
    path(P, r, k) { for (let i = 0; i + 1 < P.length; i++) B.limb(P[i], P[i + 1], r[i], r[i + 1], k); },
  };
  // how far (x, y, z) is from the skin (below 0: inside); a blob too far away to matter is passed over
  B.D = (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < S.length; i++) {
      const s = S[i], c = s.c, X = x - c[0], Y = y - c[1], Z = z - c[2], reach = s.cut ? s.R + s.k - d : d + s.k + s.R;
      if (reach <= 0 || X * X + Y * Y + Z * Z > reach * reach) continue;
      let v;
      if (s.e) {
        const m = s.m, r = s.r, a = (X * m[0] + Y * m[1] + Z * m[2]) / r[0], b = (X * m[3] + Y * m[4] + Z * m[5]) / r[1], e = (X * m[6] + Y * m[7] + Z * m[8]) / r[2];
        const k0 = sqrt(a * a + b * b + e * e);
        if (k0 < 1e-6) v = -min(r[0], r[1], r[2]);
        else { const p = a / r[0], q = b / r[1], w = e / r[2]; v = k0 * (k0 - 1) / sqrt(p * p + q * q + w * w); }
        if (s.own !== null && abs(v) < 0.3) v -= s.own(x, y, z);
      } else {
        const p = s.p, u = s.d, px = x - p[0], py = y - p[1], pz = z - p[2];
        let h = (px * u[0] + py * u[1] + pz * u[2]) / s.dd; h = h < 0 ? 0 : h > 1 ? 1 : h;
        const ex = px - u[0] * h, ey = py - u[1] * h, ez = pz - u[2] * h;
        v = sqrt(ex * ex + ey * ey + ez * ez) - (s.ra + (s.rb - s.ra) * h);
      }
      if (s.cut) { const h = max(s.k - abs(d + v), 0) / s.k; d = max(d, -v) + h * h * s.k * 0.25; }
      else { const h = max(s.k - abs(d - v), 0) / s.k; d = min(d, v) - h * h * s.k * 0.25; }
    }
    return d;
  };
  return B;
}
// the nearest place on a bent line: [how far, how far along it 0..1]
const LN = [0, 0];
function along(P, x, y, z) {
  let best = 1e9, at = 0;
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1], u = b[0] - a[0], v = b[1] - a[1], w = b[2] - a[2]; let h = ((x - a[0]) * u + (y - a[1]) * v + (z - a[2]) * w) / (u * u + v * v + w * w); h = h < 0 ? 0 : h > 1 ? 1 : h;
    const d = hypot(x - a[0] - u * h, y - a[1] - v * h, z - a[2] - w * h); if (d < best) { best = d; at = (i + h) / (P.length - 1); }
  }
  LN[0] = best; LN[1] = at; return LN;
}
const HQ = [0, 0, 0];
// a closed eye: a smooth hanging arc from (x0, y0) to (x1, y1), `sag` deep
const lid = (x0, y0, x1, y1, sag, n = 7) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1); return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - sag * 4 * t * (1 - t)]; });

// ---- the rabbit: a round loaf, its ears laid back over its shoulders
function rabbit() {
  const b = sculpt();
  b.ball([0, 0.60, -0.42], [0.72, 0.68, 0.92], 0.2);
  b.ball([0, 0.56, -0.80], [0.74, 0.65, 0.62], 0.2);
  b.ball([0, 0.15, -0.52], [0.70, 0.36, 0.86], 0.15);                                // its weight, settled on the grass
  b.ball([0, 0.46, 0.42], [0.50, 0.48, 0.50], 0.2);                                   // chest
  for (const s of [-1, 1]) {
    b.ball([s * 0.55, 0.40, -0.62], [0.30, 0.43, 0.54], 0.06, frame([0, 0, 0], s * 0.12));   // thighs
    b.ball([s * 0.62, 0.10, -0.05], [0.15, 0.10, 0.42], 0.04, frame([0, 0, 0], -s * 0.10));    // the long hind feet
    b.ball([s * 0.19, 0.10, 0.98], [0.14, 0.105, 0.28], 0.04);                       // forepaws
  }
  b.ball([0, 0.46, -1.46], [0.25, 0.25, 0.22], 0.03);                                 // its tail
  const H = frame([0, 0.61, 0.98], 0, -0.10, 0); b.at(H);
  b.ball([0, 0, 0], [0.36, 0.355, 0.42], 0.08);
  for (const s of [-1, 1]) b.ball([s * 0.19, -0.13, 0.14], [0.20, 0.20, 0.24], 0.08);
  b.ball([0, -0.04, 0.30], [0.17, 0.18, 0.20], 0.08);
  for (const s of [-1, 1]) b.ball([s * 0.065, -0.115, 0.44], [0.095, 0.08, 0.085], 0.03);
  b.ball([0, -0.045, 0.505], [0.045, 0.03, 0.03], 0.015);
  const ear = (s) => frame([s * 0.16, 0.30, -0.12], PI + s * -0.26, 0.40, 0);   // each ear's own frame: z to its tip
  const ears = [];
  for (const s of [-1, 1]) {
    const E = ear(s), t = { o: [0, 0, 0], m: turn(E, frame([0, 0, 0], 0, 0, s * 0.55)) };
    b.limb([s * 0.13, 0.22, -0.04], out(E, [0, 0, 0.2]), 0.10, 0.10, 0.06);
    b.ball(out(E, [0, 0, 0.62]), [0.195, 0.10, 0.62], 0.05, t);
    b.ball(out(E, [0, 0, 0.62]).map((v, i) => v + 0.10 * t.m[3 + i]), [0.12, 0.06, 0.48], 0.03, t, true);
    ears.push({ o: out(H, out(E, [0, 0, 0.62])), m: turn(H, t) });
  }
  b.at();
  const eye = lid(0.09, 0.055, 0.24, 0.055, 0.052);
  return {
    name: 'rabbit', size: 420, D: b.D, H, box: { lo: [-1.0, -0.10, -1.76], hi: [1.0, 1.75, 1.62] }, cell: 0.038,
    breathAt: [0, 0.7, -0.45, 0.8, 0.7, 0.9], fur: 1,
    lines: [[eye, 0.012], [[[0, -0.07], [0, -0.105], [0.035, -0.15], [0.08, -0.16]], 0.007]],
    spots: [[0, -0.04, 0.52, 0.05]], spotC: [0.90, 0.45, 0.45], dark: [0.10, 0.06, 0.05],
    colour(x, y, z, c) {
      // fawn, going to white on the belly, the paws, the tail and the muzzle, with a white blaze up its forehead
      const white = [0.95, 0.90, 0.84], h0 = into(H, x, y, z, HQ), X = abs(h0[0]), Y = h0[1], Z = h0[2], head = hypot(X / 0.46, Y / 0.46, Z / 0.58) < 1;
      c[0] = 0.74; c[1] = 0.53; c[2] = 0.36;
      mix3(c, [0.58, 0.39, 0.25], sst(0.85, 1.25, y) * 0.5);
      const fr = sst(0.15, 0.75, z) * 0.16; mix3(c, white, sst(0.40 + fr, 0.14 + fr, y) * (head ? 0 : 1));
      mix3(c, white, sst(-1.36, -1.44, z) * sst(0.30, 0.25, hypot(x, y - 0.46)));
      if (head) { mix3(c, white, sst(0.03, -0.06, X - 0.20 + 1.1 * (Y + 0.02)) * sst(0.05, 0.25, Z)); mix3(c, white, sst(0.075, 0.025, X - 0.10 * (0.1 - Y)) * sst(0.36, 0.24, Y) * sst(0.0, 0.1, Z)); }
      for (const s of [-1, 1]) {
        const E = ears[s < 0 ? 0 : 1], h = into(E, x, y, z, HQ), a = hypot(h[0] / 0.13, h[2] / 0.50);
        if (h[2] > -0.62 && hypot(h[0] / 0.23, h[1] / 0.17, h[2] / 0.70) < 1) mix3(c, [0.50, 0.33, 0.22], sst(-0.5, 0.6, h[2]) * 0.7);
        if (h[1] > -0.02) mix3(c, [0.95, 0.58, 0.55], sst(1.02, 0.80, a));
      }
    },
  };
}

// ---- the tortoise: a high domed shell of plates, its head out and resting on the grass
const SHELL_C = [0, 0.30, -0.12], SHELL_R = [1.0, 0.94, 1.26], RIM = 0.20;
// the plates: five down the middle, four on each side (directions from the shell's middle, the shell made round)
const PLATES = [];
for (const a of [-64, -32, 0, 32, 64]) PLATES.push([0, cos(a * PI / 180), sin(a * PI / 180)]);
for (const s of [-1, 1]) for (const a of [-54, -17, 17, 54]) { const w = a * PI / 180, u = cos(w); PLATES.push([s * u * 0.86, u * 0.51, sin(w)]); }
// how far a place on the dome is from the edge of its plate (0 on the edge)
function plateEdge(x, y, z) {
  let X = (x - SHELL_C[0]) / SHELL_R[0], Y = (y - SHELL_C[1]) / SHELL_R[1], Z = (z - SHELL_C[2]) / SHELL_R[2]; const l = hypot(X, Y, Z) || 1; X /= l; Y /= l; Z /= l;
  let a = 9, b = 9;
  for (const p of PLATES) { const d = hypot(X - p[0], Y - p[1], Z - p[2]); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
  const rim = abs(Y - RIM), e = Y < RIM ? 9 : (b - a) * 0.5;
  return min(e, rim);
}
const relief = (x, y, z) => (y < 0.2 ? 0 : 0.065 * sst(0.0, 0.17, plateEdge(x, y, z)));
const TH = frame([0, 0.31, 1.86]);     // the tortoise's head
function limbsOf(b) {
  for (const s of [-1, 1]) {
    b.limb([s * 0.62, 0.17, 0.78], [s * 1.02, 0.14, 1.12], 0.21, 0.19, 0.08); b.ball([s * 1.08, 0.10, 1.24], [0.20, 0.12, 0.24], 0.06, frame([0, 0, 0], s * 0.35));
    b.limb([s * 0.60, 0.17, -0.90], [s * 0.96, 0.14, -1.20], 0.21, 0.19, 0.08); b.ball([s * 1.04, 0.10, -1.26], [0.20, 0.12, 0.22], 0.06, frame([0, 0, 0], s * 0.8));
    for (const a of [-1, 0, 1]) b.ball([s * (1.14 + a * 0.09), 0.06, 1.44 - abs(a) * 0.03 - a * 0.04], [0.045, 0.05, 0.085], 0.02, frame([0, 0, 0], s * (0.35 + a * 0.25)));   // claws
  }
  b.limb([0, 0.18, -1.2], [0.05, 0.10, -1.66], 0.15, 0.04, 0.06);                      // tail
  b.limb([0, 0.24, 0.85], [0, 0.26, 1.60], 0.20, 0.215, 0.08);                         // neck
  b.at(TH);
  b.ball([0, 0.04, 0], [0.36, 0.32, 0.38], 0.08);
  b.ball([0, -0.08, 0.20], [0.28, 0.21, 0.26], 0.08);
  for (const s of [-1, 1]) b.ball([s * 0.245, 0.08, 0.13], [0.10, 0.11, 0.12], 0.04);  // lids
  b.at();
}
function tortoise() {
  const b = sculpt(), limbs = sculpt();       // (limbs: the same without the shell, to tell skin from shell)
  for (const q of [b, limbs]) limbsOf(q);
  b.ball([0, 0.30, -0.12], [1.14, 0.15, 1.42], 0.03);                                  // the rim
  b.ball(SHELL_C, SHELL_R, 0.05, null, false, relief);
  const eye = lid(0.06, 0.105, 0.265, 0.095, 0.058).map(([z, y]) => [0.4, y, z]);
  const mouth = [[0, -0.105, 0.7], [0.12, -0.11, 0.65], [0.25, -0.115, 0.50], [0.36, -0.105, 0.36], [0.42, -0.07, 0.25]];
  return {
    name: 'tortoise', size: 430, D: b.D, H: TH, box: { lo: [-1.40, -0.10, -1.74], hi: [1.40, 1.36, 2.34] }, cell: 0.041, side: true,
    breathAt: [0, 0.35, 1.45, 0.6, 0.5, 0.7], fur: 0, plates: true,
    lines: [[eye, 0.013], [mouth, 0.010]], spots: [[0.055, 0.0, 0.452, 0.018]], spotC: [0.10, 0.09, 0.05], dark: [0.07, 0.07, 0.03],
    colour(x, y, z, c) {
      c[0] = 0.47; c[1] = 0.56; c[2] = 0.25;
      mix3(c, [0.72, 0.74, 0.44], sst(0.26, 0.08, y) * 0.8);
      if (y < 0.12 && z > 1.42 && abs(x) > 0.8) mix3(c, [0.86, 0.85, 0.68], 1);
      mix3(c, [0.62, 0.38, 0.15], sst(0.0, 0.035, limbs.D(x, y, z)) * sst(0.165, 0.19, y));      // the shell's own colour: the plates are drawn there
    },
  };
}
// (named here, not by make.name: the release build renames functions, and PLACES[make.name] was undefined there)
export const MAKERS = [['rabbit', rabbit], ['tortoise', tortoise]];

// ---------------------------------------------------------------- working one out, a little at a time
// The marks of a face, laid on the skin: each point is carried along `dir` of the head's frame until it meets the skin
function marks(A) {
  const L = [], q = [0, 0, 0];
  for (const [P, w] of A.lines) {
    P.forEach((p, i) => {
      const o = p.length > 2 ? p : [p[0], p[1], 1.0], d = [0, 0, -1];      // (on a round head the marks come in towards its middle)
      if (p.length > 2) { const l = hypot(p[0], 0.8 * (p[2] - 0.08)); d[0] = -p[0] / l; d[2] = -0.8 * (p[2] - 0.08) / l; }
      for (let t = 0, n = 0; n < 200; n++) { for (let k = 0; k < 3; k++) q[k] = o[k] + d[k] * t; const u = out(A.H, q), v = A.D(u[0], u[1], u[2]); if (v < 0.001) break; t += v * 0.7; }
      L.push(new THREE.Vector4(q[0], q[1], q[2], i ? w : -w));   // (below 0: a new line starts here)
    });
  }
  return L;
}
// bake(A, sun, curve): a generator; each step is a short piece of work, its last value the finished mesh. sun: towards the sun in
// the animal's axes; curve: how much the world falls away under it (it bends with the ground: units per unit squared)
export function* bake(A, sun, curve) {
  const D = A.D, B = A.box, cell = A.cell;
  // the mesher asks along rows: far from the skin the next answers are known without working them out
  let lx = 0, ly = 9e9, lz = 0, ld = 0, sham = false;
  const field = (x, y, z) => {
    if (sham) return 0;
    if (y === ly && z === lz) { const s = x - lx; if (s < abs(ld) * 0.5 - cell * 1.5) return ld > 0 ? ld - s : ld + s; }
    ld = D(x, y, z); lx = x; ly = y; lz = z; return ld;
  };
  const M = makeMesher(cell, field, B);
  while (!M.step()) yield;
  sham = true; const { pos, idx } = M.done();       // (its own normals would all be worked out at once: they are made below)
  yield;
  const n = pos.length / 3, nrm = new Int16Array(n * 4), col = new Uint8Array(n * 4), light = new Uint8Array(n * 4), c = [0, 0, 0], w = A.breathAt, e = 0.012;
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const a = D(x + e, y - e, z - e), b = D(x - e, y - e, z + e), g = D(x - e, y + e, z - e), h = D(x + e, y + e, z + e);
    let X = a - b - g + h, Y = -a - b + g + h, Z = -a + b - g + h; const l = hypot(X, Y, Z) || 1; X /= l; Y /= l; Z /= l;
    // how open the place is to the sky: how fast the skin falls away in front of it (the ground counts too)
    let occ = 0; for (const [s, k] of [[0.07, 0.5], [0.18, 0.32], [0.42, 0.22]]) { const v = min(D(x + X * s, y + Y * s, z + Z * s), y + Y * s + 0.02); occ += k * max(0, s - v) / s; }
    // whether the sun reaches it, with soft edges
    const face = X * sun[0] + Y * sun[1] + Z * sun[2]; let sh = face < -0.10 ? 0 : 1;
    if (sh) for (let t = 0.06, k = 0; k < 14 && t < 2.4; k++) { const py = y + Y * 0.03 + sun[1] * t; if (py > B.hi[1]) break; const v = D(x + X * 0.03 + sun[0] * t, py, z + Z * 0.03 + sun[2] * t); sh = min(sh, 0.5 + 6 * v / t * 0.5); if (sh <= 0) { sh = 0; break; } t += max(v, 0.035); }
    sh *= sst(-0.10, 0.30, face);                      // (where the sun only grazes it, no edge)
    A.colour(x, y, z, c);
    const p = (x - w[0]) / w[3], q = (y - w[1]) / w[4], r = (z - w[2]) / w[5];
    nrm[i * 4] = X * 32767; nrm[i * 4 + 1] = Y * 32767; nrm[i * 4 + 2] = Z * 32767;
    for (let k = 0; k < 3; k++) col[i * 4 + k] = 255 * sqrt(max(0, min(1, c[k])));       // (kept as square roots: finer in the dark)
    light[i * 4] = 255 * max(0, 1 - occ); light[i * 4 + 1] = 255 * max(0, min(1, sh)); light[i * 4 + 2] = 255 * exp(-1.3 * (p * p + q * q + r * r)) * sst(0, 0.15, y);
    if ((i & 63) === 63) yield;
  }
  // its shadow on the ground: a sheet a little wider than it is, darker where the sky or the sun is hidden
  const NG = 56, far = [B.hi[1] * abs(sun[0]) / sun[1], B.hi[1] * abs(sun[2]) / sun[1]], mg = 0.35;
  const x0 = B.lo[0] - mg - (sun[0] > 0 ? far[0] : 0), x1 = B.hi[0] + mg + (sun[0] < 0 ? far[0] : 0), z0 = B.lo[2] - mg - (sun[2] > 0 ? far[1] : 0), z1 = B.hi[2] + mg + (sun[2] < 0 ? far[1] : 0);
  const gp = new Float32Array((NG + 1) * (NG + 1) * 3), gs = new Uint8Array((NG + 1) * (NG + 1)), gi = new Uint16Array(NG * NG * 6);
  for (let j = 0, o = 0; j <= NG; j++) {
    for (let i = 0; i <= NG; i++, o++) {
      const x = x0 + (x1 - x0) * i / NG, z = z0 + (z1 - z0) * j / NG;
      let sh = 1, occ = 0;
      for (let t = 0.03, k = 0; k < 22 && sun[1] * t < B.hi[1]; k++) { const v = D(x + sun[0] * t, sun[1] * t, z + sun[2] * t); sh = min(sh, 0.5 + 7 * v / (t + 0.12) * 0.5); if (sh <= 0) { sh = 0; break; } t += max(v * 0.9, 0.04); }
      for (const [s, k] of [[0.08, 0.35], [0.25, 0.35], [0.6, 0.3]]) occ += k * max(0, min(1, (s - D(x, s, z)) / s));
      gp[o * 3] = x; gp[o * 3 + 1] = -curve * (x * x + z * z); gp[o * 3 + 2] = z; gs[o] = i && j && i < NG && j < NG ? 255 * min(1, 0.72 * (1 - sh) + 0.45 * occ) : 0;
    }
    if (j & 1) yield;
  }
  for (let j = 0, k = 0; j < NG; j++) for (let i = 0; i < NG; i++) { const a = i + (NG + 1) * j, b = a + 1, c2 = a + NG + 1, d = c2 + 1; gi.set([a, c2, b, b, c2, d], k); k += 6; }
  yield;
  for (let i = 0; i < n; i++) pos[i * 3 + 1] -= curve * (pos[i * 3] ** 2 + pos[i * 3 + 2] ** 2);
  return { pos, nrm, col, light, idx, marks: marks(A), sheet: { pos: gp, dark: gs, idx: gi } };
}

// ---------------------------------------------------------------- the picture
const NMK = 13;                  // points of the lines of a face
const BREATH = 0.02;             // how far the flank rises with a breath (units)
const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec3 aCol; in vec3 aLit;
uniform vec3 uAt;        // its place (the ground under its middle), from the camera, in the game's axes
uniform vec3 uX, uY, uZ; // its axes (right, up, nose), in the game's
uniform vec4 uBig;       // its size (m per unit), its breath 0..1, 1: a coat of fur, 1: a shell of plates
out vec3 vL; out vec3 vWp; out vec3 vN; out vec3 vM; out vec3 vC; out vec2 vLit;
void main() {
  vec3 p = position + vec3(0., ${BREATH.toFixed(3)} * uBig.y * aLit.z, 0.), n = normal;   // (its breath lifts it straight up, as wampo.js lifts whoever stands on it)
  vec3 w = uAt + (uX * p.x + uY * p.y + uZ * p.z) * uBig.x;
  vL = position; vM = n; vC = aCol * aCol; vLit = aLit.xy; vWp = w; vN = uX * n.x + uY * n.y + uZ * n.z;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec3 uX, uY, uZ;
uniform vec4 uBig;
uniform vec4 uSkyL;      // the sky's own light
uniform vec3 uCurl;      // a curled body: the middle it goes round (x, z), and at what radius (0: the body runs along z)
uniform vec3 uHeadO; uniform mat3 uHeadM;   // the head's own frame
uniform vec4 uMk[NMK];   // the lines of its face, point after point (w: half width; below 0: a new line starts)
uniform float uAir2;    // the camera is under this world's sky
uniform vec4 uSpot; uniform vec3 uSpotC, uDark;
uniform vec3 uPl[13];    // the shell's plates
uniform vec3 uShC, uShR;
in vec3 vL; in vec3 vWp; in vec3 vN; in vec3 vM; in vec3 vC; in vec2 vLit;
// the strands of the coat at q (metres: across, up, along), read on the side of it that n faces; f = across, along
float strands(vec3 q, vec3 w, vec2 f, vec2 g) { return dot(w, vec3(texture(uMap, vec2(q.y * f.x, q.z * g.x + g.y)).g, texture(uMap, vec2(q.x * f.x, q.z * g.x + g.y)).g, texture(uMap, q.xy * vec2(f.x, f.y)).g)); }
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN), p = vL, m = normalize(vM), alb = vC;
  float S = uBig.x, near = 1. - ss(80., 900., d), gloss = 0., petal = 0.;
  if (uBig.z > .5) {
    // fur: strands that lie along the body, at three sizes
    vec3 q = p * S, along = vec3(0., 0., 1.), acr = vec3(1., 0., 0.);
    if (uCurl.z > 0.) {
      vec2 o = p.xz - uCurl.xy; float r = length(o), a1 = atan(o.x, o.y) / TAU, a2 = atan(-o.x, -o.y) / TAU + .5;
      float a = fwidth(a1) < fwidth(a2) + 1e-5 ? a1 : a2;       // (the angle has a seam: read on its other side there)
      q = vec3(r * S, q.y, a); acr = vec3(o.x, 0., o.y) / max(r, 1e-3); along = vec3(acr.z, 0., -acr.x);
    } else q.z /= TAU * .62 * S;
    vec4 wob = texture(uMap, p.xz * .55 + p.y * .31); q.xy += (wob.rg - .5) * 26. + (texture(uMap, p.zy * 2.3 + p.x).rg - .5) * 7.;   // the strands wander a little
    vec3 w = abs(vec3(dot(m, acr), m.y, dot(m, along))); w *= w; w *= w; w /= w.x + w.y + w.z;
    // (along: whole turns of the noise, so that a round coat closes on itself)
    float f1 = strands(q, w, vec2(.010, .0030), vec2(5., 0.)), f2 = strands(q, w, vec2(.075, .011), vec2(19., .37)), f3 = strands(q, w, vec2(.55, .07), vec2(120., .11));
    // (each size gives way to an even tone before its repeats could show as a weave; broad soft locks stay from afar)
    float f0 = strands(q + 31., w, vec2(.0023, .0009), vec2(2., .6));
    f1 = mix(.5, f1, 1. - .8 * ss(400., 2600., d)); f2 = mix(.5, f2, 1. - ss(200., 1100., d));
    float fur = f0 * .36 + f1 * .34 + f2 * .36 + f3 * .30 * near;
    alb *= .70 + .52 * fur;
    n = normalize(n + (uX * (f2 - .5) + uZ * (f1 - .5) * .7 + uY * (f3 - .5) * near) * .24);
  } else {
    // a skin of small scales, and the shell: plates with a dark edge and rings of growth, moss and flowers on its top
    vec3 w = abs(m); w *= w; w *= w; w /= w.x + w.y + w.z; vec3 q = p * S;
    vec4 t1 = texture(uMap, q.zy * .006) * w.x + texture(uMap, q.xz * .006) * w.y + texture(uMap, q.xy * .006) * w.z;
    vec4 t2 = texture(uMap, q.zy * .06) * w.x + texture(uMap, q.xz * .06) * w.y + texture(uMap, q.xy * .06) * w.z;
    vec3 q2 = vec3(q.x + .6 * q.z, q.y + .3 * q.x, q.z - .6 * q.x) * .00137;     // a broader, turned reading, so that no repeat shows
    vec4 t0 = texture(uMap, q2.zy) * w.x + texture(uMap, q2.xz) * w.y + texture(uMap, q2.xy) * w.z;
    t1 = mix(t0, t1, .55 - .4 * ss(500., 2500., d)); t2 = mix(mix(vec4(.5), t0, .5), t2, 1. - ss(120., 700., d));
    vec3 e = (p - uShC) / uShR; float er = length(e); vec3 en = e / er;
    float shell = ss(.06, .10, vC.r - vC.g);
    if (shell > 0.) {
      float a = 9., b = 9., id = 0.;
      for (int i = 0; i < 13; i++) { float k = distance(en, uPl[i]); if (k < a) { b = a; a = k; id = float(i); } else if (k < b) b = k; }
      bool low = en.y < ${RIM.toFixed(2)};
      float edge = (b - a) * .5, ang = atan(en.x, en.z) / TAU * 24. + .5, rows = abs(fract(ang) - .5);
      if (low) { edge = min((.5 - rows) * .24, 9.); id = floor(ang) + 20.; }
      edge = min(edge, abs(en.y - ${RIM.toFixed(2)}));
      float px = fwidth(p.x) + fwidth(p.y) + fwidth(p.z), ed2 = edge + (t1.r - .5) * .012;
      vec3 pl = mix(vec3(.60, .33, .10), vec3(.86, .62, .27), ss(.05, .24, ed2)) * (.86 + .28 * hs(id));
      pl *= 1. - .22 * (.5 + .5 * sin(ed2 * 150.)) * ss(.02, .05, ed2) * (1. - ss(.004, .02, px));
      pl = mix(vec3(.13, .075, .03), pl, ss(.006, .006 + .022 + px, ed2));
      // moss from the top down, and flowers in it
      float mb = en.y * .64 + (texture(uMap, q.xz * .0011 + .23).g - .5) * .75, ms = ss(.53, .59, mb + (t1.r - .5) * .10 + (t2.g - .5) * .05 + .05 * ss(.06, .0, edge));
      pl = mix(pl, mix(vec3(.19, .36, .09), vec3(.44, .62, .20), t2.r * .6 + t1.a * .4), ms);
      vec2 fc = q.xz / 7., fi = floor(fc); float h = h21(fi), fr = length(fc - fi - .5 - .5 * vec2(h21(fi + 3.7) - .5, h21(fi + 9.1) - .5));
      petal = step(.40, h) * ss(.24, .17, fr) * step(.60, mb) * ss(.25, .4, texture(uMap, q.xz * .004).r) * (1. - ss(.6, 1.8, px * S));
      vec3 fl = h < .66 ? vec3(1., .95, .92) : h < .84 ? vec3(1., .62, .72) : vec3(1., .82, .25);
      pl = mix(pl, mix(vec3(.98, .72, .12), fl, ss(.06, .08, fr)), petal);
      alb = mix(alb, pl, shell); gloss = .22 * shell * (1. - ms);
    }
    float sc = t2.b * .6 + t1.a * .4;
    alb *= mix(.70 + .55 * sc, .86 + .26 * t2.r, shell);
    n = normalize(n + (uX * (t2.r - .5) + uZ * (t2.g - .5) + uY * (t1.a - .5)) * .28);
  }
  // the face
  vec3 h = (p - uHeadO) * uHeadM; h.x = abs(h.x);
  float line = 0., spot = 0.;
  if (dot(h, h) < .55) {
    float aa = fwidth(p.x) + fwidth(p.y) + fwidth(p.z);
    for (int i = 1; i < NMK; i++) {
      vec4 e = uMk[i]; if (e.w <= 0.) continue;
      vec3 a = uMk[i - 1].xyz, ba = e.xyz - a, pa = h - a; float k = length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.));
      line = max(line, ss(e.w + max(.004, aa * .5), e.w - max(.004, aa * .5), k));
    }
    spot = ss(uSpot.w, uSpot.w * .82, length((h - uSpot.xyz) * vec3(1., 1.25, 1.)));
    alb = mix(mix(alb, uSpotC, spot), uDark, line * .92);
  }
  // light: the sun (worked out ahead: it never moves here), the sky seen between the folds, light back from the meadow
  float ndl = dot(n, uSun), ao = .22 + .78 * vLit.x, sh = nearShade(vWp) * vLit.y, up = dot(n, uY);
  vec3 c = alb * (SUNC * 1.42 * sat(ndl * .86 + .14) * sh + uSkyL.rgb * (uSkyL.w * (1.55 + .55 * up) * ao) + vec3(.46, .45, .36) * (sat(.55 - .45 * up) * ao) + vec3(.03, .035, .05) * ao);
  float rim = pow(sat(1. + dot(n, rd)), 2.5);
  c += alb * SUNC * (.55 * rim * sat(ndl + .55) * (.35 + .65 * sh) * mix(.4, 1., uBig.z) * ao);              // light caught in the fur at its edge
  c += SUNC * ((gloss + .25 * spot) * sh * pow(max(dot(n, normalize(uSun - rd)), 0.), 34.));
  c = mix(c, vec3(.66, .78, .98) * 1.05, (1. - exp(-d / 26000.)) * uAir2);                                         // far off, the blue of the air between
  fragColor = fin(throughAir(c, rd));
}`;
// its shadow on the ground: a dark sheet, drawn a hair nearer than it is so that it lies on the grass without trembling
const SHEET_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in float aDark; uniform vec3 uAt, uX, uY, uZ; uniform vec4 uBig; out float vD;
void main() { vec3 p = position, w = uAt + (uX * p.x + uY * p.y + uZ * p.z) * uBig.x; vD = aDark; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w * .994, 1.); }`;
const SHEET_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in float vD;
void main() { if (vD < .01) discard; fragColor = vec4(vec3(.035, .075, .10), .80 * vD * uSp.w); }`;

// ---------------------------------------------------------------- the three, on their world
// where each lies: how far from the lake over the ground (m), which way from it (0: f0, towards its right as seen from above),
// and which way its nose points (0: back to the lake). The sun stands
// 45 to 60 degrees high there, and a little to one side of each face
const PLACES = { rabbit: [20000, -1.7, -0.4], tortoise: [35000, 1.3, 0.45] };
const BUILD = 80e3, SHOW = 150e3, V3 = THREE.Vector3;

// U: the space uniforms, F: the frame, wd: the lake's world, m: the unit direction of the lake from its centre, f0: a unit
// direction along the ground at the lake
export function createGiants(U, F, wd, m, f0) {
  const group = new THREE.Group(); group.name = 'lake giants';
  const s0 = new V3().crossVectors(m, f0), sunU = F.dirToUniverse(G.uSun0.value.clone()).normalize();   // (the sun never moves in the universe)
  const sky = { value: new THREE.Vector4(...(wd.look.sky || [0.5, 0.6, 0.8, 0.4])) }, air = { value: 1 };
  const list = MAKERS.map(([name, make]) => {
    const [far, way, nose] = PLACES[name], a = far / wd.r;
    const go = f0.clone().multiplyScalar(cos(way)).addScaledVector(s0, sin(way)), up = m.clone().multiplyScalar(cos(a)).addScaledVector(go, sin(a)).normalize();
    const back = m.clone().multiplyScalar(sin(a)).addScaledVector(go, -cos(a)).normalize(), side = new V3().crossVectors(up, back);
    const z = back.clone().multiplyScalar(cos(nose)).addScaledVector(side, sin(nose)).normalize(), x = new V3().crossVectors(up, z).normalize();
    const at = up.clone().multiplyScalar(radiusAt(up.x, up.y, up.z, wd.r, wd.lat)).add(wd.c);
    return { name, at, up, x, z, km: far / 1000, size: 0, height: 0, triangles: 0, ms: 0, worst: 0, frames: 0, make, A: null, work: null, mesh: null, sheet: null, u: null, phase: far % 7 };
  });
  // for tests and labels: a place given in an animal's own units, in the universe
  const place = (g, x, y, z) => g.at.clone().addScaledVector(g.x, x * g.A.size).addScaledVector(g.up, y * g.A.size).addScaledVector(g.z, z * g.A.size);
  for (const g of list) { g.A = g.make(); const B = g.A.box; g.size = g.A.size * max(B.hi[0] - B.lo[0], B.hi[2] - B.lo[2]); g.height = g.A.size * B.hi[1]; g.face = place(g, ...g.A.H.o); g.faceDir = new V3().addScaledVector(g.x, g.A.H.m[6]).addScaledVector(g.up, g.A.H.m[7]).addScaledVector(g.z, g.A.H.m[8]); }

  function finish(g, R) {
    const A = g.A, geo = (o) => { const b = new THREE.BufferGeometry(); for (const k in o) b.setAttribute(k, new THREE.BufferAttribute(...o[k])); b.boundingSphere = new THREE.Sphere(new V3(), 1e12); return b; };
    const V = (v) => ({ value: new V3(...v) }), H = A.H.m;
    g.u = { ...U, uAt: { value: new V3() }, uX: { value: new V3() }, uY: { value: new V3() }, uZ: { value: new V3() }, uBig: { value: new THREE.Vector4(A.size, 0, A.fur, A.plates ? 1 : 0) }, uSkyL: sky, uAir2: air,
      uCurl: V(A.curl || [0, 0, 0]), uHeadO: V(A.H.o), uHeadM: { value: new THREE.Matrix3().fromArray(H) },
      uMk: { value: [...R.marks, ...Array.from({ length: NMK - R.marks.length }, () => new THREE.Vector4(0, 0, 0, -1))] },
      uSpot: { value: new THREE.Vector4(...A.spots[0]) }, uSpotC: V(A.spotC), uDark: V(A.dark), uPl: { value: PLATES.map((p) => new V3(...p).normalize()) }, uShC: V(SHELL_C), uShR: V(SHELL_R) };
    const b = geo({ position: [R.pos, 3], normal: [R.nrm, 4, true], aCol: [R.col, 4, true], aLit: [R.light, 4, true] }); b.setIndex(new THREE.BufferAttribute(R.idx, 1));
    g.mesh = new THREE.Mesh(b, worldMaterial({ vert: VERT, frag: FRAG, uniforms: g.u, defines: { NMK } })); g.mesh.name = 'giant ' + g.name;
    const s = geo({ position: [R.sheet.pos, 3], aDark: [R.sheet.dark, 1, true] }); s.setIndex(new THREE.BufferAttribute(R.sheet.idx, 1));
    g.sheet = new THREE.Mesh(s, worldMaterial({ vert: SHEET_VERT, frag: SHEET_FRAG, uniforms: g.u, transparent: true, depthWrite: false })); g.sheet.name = 'shadow of the ' + g.name;
    for (const o of [g.mesh, g.sheet]) { o.frustumCulled = false; group.add(o); }
    // the top of its drawn skin over (x, z), bent with the world and lifted by its breath (units), or null off it
    const top = meshTop(R, A.cell, A.box), w = A.breathAt, cv = A.size / (2 * wd.r);
    g.skin = (x, z) => {
      const h = top(x, z); if (h === -1) return null;
      const y = h + cv * (x * x + z * z), a = (x - w[0]) / w[3], b = (y - w[1]) / w[4], c = (z - w[2]) / w[5];
      return h + BREATH * g.u.uBig.value.y * Math.exp(-1.3 * (a * a + b * b + c * c)) * sst(0, 0.15, y);
    };
    g.triangles = R.idx.length / 3; g.work = null;
  }
  const v = new V3();
  // each frame: camU: the camera in the universe, alt: its height over the ground (m)
  function update(dt, camU, time, alt) {
    group.visible = alt < SHOW; if (!group.visible) return;
    if (alt < BUILD) {
      // one at a time, the nearest first, a few milliseconds a frame
      let g = null, best = 1e18; for (const q of list) if (!q.mesh) { const d = q.work ? -1 : q.at.distanceToSquared(camU); if (d < best) { best = d; g = q; } }
      if (g) {
        const t0 = performance.now(), budget = best < 1e8 || alt < 6000 ? 6 : 3;
        if (!g.work) g.work = bake(g.A, [sunU.dot(g.x), sunU.dot(g.up), sunU.dot(g.z)], g.A.size / (2 * wd.r));
        let r; do r = g.work.next(); while (!r.done && performance.now() - t0 < budget);
        if (r.done) finish(g, r.value);
        const t = performance.now() - t0; g.ms += t; g.worst = max(g.worst, t); g.frames++;
      }
    }
    air.value = sst(30e3, 3e3, alt);
    // over the edge of the world an animal is hidden: how far the ground's edge is from the camera, and from its top
    const dc = wd.r + max(alt, 1), edge = sqrt(dc * dc - wd.r * wd.r);
    for (const g of list) {
      if (!g.mesh) continue;
      v.copy(g.at).sub(camU); const d = v.length();
      const on = d < edge + sqrt(2 * wd.r * g.height + g.height * g.height) + g.size; g.mesh.visible = g.sheet.visible = on; if (!on) continue;
      g.u.uAt.value.copy(F.dirToGame(v)); F.dirToGame(g.u.uX.value.copy(g.x)); F.dirToGame(g.u.uY.value.copy(g.up)); F.dirToGame(g.u.uZ.value.copy(g.z));
      g.u.uBig.value.y = 0.5 - 0.5 * cos(time * 0.95 + g.phase);
    }
  }
  return { group, update, list, place };
}
