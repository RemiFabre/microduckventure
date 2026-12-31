// ============================================================================
// The places of Fernwood, and the ground they stand on: a table hill with a waterfall, a river and its lake, a canyon,
// tar pools, hills all over the world. Numbers only (no meshes: fern_scene.js), so that the walker, the creatures, the
// plants and the picture all read the same ground.
//
// Places are given in metres from the clearing: d towards the volcano, s to the right of whoever looks at it.
// ============================================================================
import { hashu } from './surface.js';

const { sin, cos, abs, min, max, hypot, floor, sqrt, PI } = Math;
const ss = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };

// ---- where things are
export const FALL = { d: -120, s: 411, foot: 394, top: 34 };                // the waterfall: its lip, where it lands, its height
export const POOL = { d: -120, s: 384, R: 15 }, LAKE = { d: 252, s: 186, R: 40 }, SPRING = { d: -120, s: 432, R: 6 };
const RIVER = [[-120, 371], [-104, 344], [-44, 312], [4, 268], [62, 246], [120, 232], [178, 206], [213.5, 194]];
const CANYON = [[58, -203], [80, -228], [90, -260], [120, -286], [158, -300], [182, -332]];
export const TAR = [{ d: -290, s: 90, R: 17 }, { d: -258, s: 113, R: 9 }, { d: -306, s: 126, R: 8 }];
export const GROVE = { d: -190, s: -170, R: 40 }, BONES = { d: -80, s: -290 }, TREE = { d: -430, s: -70 };
export const REX = { d: 205, s: -30, R: 44 }, HERD = { d: -130, s: 232, a: 150, b: 50 };
// calm spots, each with a flat stone to stop at: where, and where it looks
export const SEATS = [
  { id: 'lookout', d: -104, s: 416, to: [-130, 232] }, { id: 'lake', d: 216, s: 158, to: [420, 190] },
  { id: 'knoll', d: 400, s: -330, to: [1500, 0] }, { id: 'tree', d: -398, s: -70, to: [0, 0] },
];
// the big mushrooms of the grove: d, s, height (a cap is 0.62 of it wide each way). The duck bounces on the caps, from low to high
export const SHROOMS = [[-172, -160, 1.7], [-178, -152, 2.2], [-168, -170, 2], [-184, -163, 3.2], [-180, -176, 4.4], [-193, -157, 6], [-196, -176, 8.5], [-208, -164, 11.5], [-186, -192, 7], [-207, -186, 15], [-218, -150, 5], [-176, -140, 5.5], [-221, -174, 3], [-160, -186, 6.5]];
// fossils to find (up: metres over the ground), and the rare egg, behind the falling water
export const FOSSILS = [{ d: 123, s: -288, up: 0.9 }, { d: BONES.d, s: BONES.s, up: 0.9 }, { d: -273, s: 101, up: 0.9 }, { d: -196, s: -176, up: 9.6 }, { d: -447, s: -80, up: 0.9 }];
export const EGG = { d: -120, s: 400.2 };

// a smooth line through points, one point every `step` metres or so: [d, s, metres along]
export function smooth(P, step) {
  const out = []; let al = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[max(i - 1, 0)], b = P[i], c = P[i + 1], e = P[min(i + 2, P.length - 1)], n = Math.ceil(hypot(c[0] - b[0], c[1] - b[1]) / step);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n, q = [0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t * t * t));
      if (out.length) { const l = out[out.length - 1]; al += hypot(q[0] - l[0], q[1] - l[1]); }
      out.push([q[0], q[1], al]);
    }
  }
  return out;
}
export const riverLine = smooth(RIVER, 5), canyonLine = smooth(CANYON, 4);
// how far (d, s) is from such a line; NEAR.al: how far along it
const NEAR = { al: 0 };
function off(L, d, s) {
  let best = 1e18;
  for (let i = 0; i < L.length - 1; i++) {
    const a = L[i], b = L[i + 1], ux = b[0] - a[0], uy = b[1] - a[1], l2 = ux * ux + uy * uy; let t = ((d - a[0]) * ux + (s - a[1]) * uy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const x = d - a[0] - ux * t, y = s - a[1] - uy * t, q = x * x + y * y; if (q < best) { best = q; NEAR.al = a[2] + t * (b[2] - a[2]); }
  }
  return sqrt(best);
}
// metres to the water's edge (under 0: in it); the same for the tar
export const RW = 4.4;   // half the river's width
export function waterAt(d, s) {
  if (d < -160 || d > 320 || s < 120 || s > 425) return 1e3;
  return min(hypot(d - POOL.d, s - POOL.s) - POOL.R, hypot(d - LAKE.d, s - LAKE.s) - LAKE.R, off(riverLine, d, s) - RW);
}
export function tarAt(d, s) { if (d < -340 || d > -220 || s < 40 || s > 160) return 1e3; let m = 1e3; for (const t of TAR) m = min(m, hypot(d - t.d, s - t.s) - t.R); return m; }
const herdAt = (d, s) => abs(hypot((d - HERD.d) / HERD.a, (s - HERD.s) / HERD.b) - 1) * HERD.b;

// may a plant stand here? size: 0 low, 1 a bush or a rock, 2 a tree
export function clear(d, s, size) {
  if (waterAt(d, s) < (size ? 5 : 1.2) || tarAt(d, s) < (size ? 5 : 1.5)) return true;
  if (d > 30 && d < 210 && s < -180 && s > -360) { const x = off(canyonLine, d, s); if (x < (size ? 10 : 2.4) || (size > 1 && x < 36)) return true; }
  if (abs(d - FALL.d) < (size > 1 ? 45 : size ? 14 : 4.5) && s > 360 && s < 440) return true;
  if (hypot(d - BONES.d, s - BONES.s) < (size ? 17 : 9) || hypot(d - TREE.d, s - TREE.s) < (size ? 34 : 9) || hypot(d - GROVE.d, s - GROVE.s) < (size ? 38 : 0)) return true;
  if (size && (abs(hypot(d - REX.d, s - REX.s) - REX.R) < 8 || herdAt(d, s) < 11)) return true;
  for (const q of SEATS) if (hypot(d - q.d, s - q.s) < (size > 1 ? 26 : size ? 9 : 3.6)) return true;
  return false;
}

// ---- a piece of ground given by its heights on a grid (m over the ball; under 0: the ball's own ground shows). The mesh
// has the same corners and the same diagonals, so a foot is always on what is seen
function patch(d0, s0, d1, s1, step, raw, skip) {
  const nd = Math.ceil((d1 - d0) / step) + 1, ns = Math.ceil((s1 - s0) / step) + 1, H = new Float32Array(nd * ns).fill(-1);
  for (let j = 0; j < ns; j += 8) for (let i = 0; i < nd; i += 8) {
    if (skip && skip(d0 + (i + 4) * step, s0 + (j + 4) * step, 6 * step)) continue;
    for (let b = j; b < min(j + 8, ns); b++) for (let a = i; a < min(i + 8, nd); a++) H[a + b * nd] = a && b && a < nd - 1 && b < ns - 1 ? max(raw(d0 + a * step, s0 + b * step), -1) : -1;
  }
  return { d0, s0, step, nd, ns, H, at(d, s) {
    const x = (d - d0) / step, y = (s - s0) / step; if (!(x >= 0 && y >= 0 && x < nd - 1 && y < ns - 1)) return -1;
    const i = floor(x), j = floor(y), u = x - i, v = y - j, k = i + j * nd, a = H[k], b = H[k + 1], c = H[k + nd], e = H[k + nd + 1];
    return u + v < 1 ? a + (b - a) * u + (c - a) * v : e + (c - e) * (1 - u) + (b - e) * (1 - v);
  } };
}
const bank = (D, h) => h * ss(-0.9, 0.8, D) * ss(5, 1.7, D) - 0.12;
const LC = canyonLine[canyonLine.length - 1][2];
const table = (d, s) => {   // the table hill: a cliff on the side of the clearing, with a notch where the water falls; a long slope behind
  const a = d - FALL.d, b = s - 395, front = b + 2.4 * sin(a * 0.13 + 1) * ss(8, 20, abs(a)) + 1.6 * sin(a * 0.37) * ss(8, 20, abs(a)) - 7 * Math.exp(-(a * a) / 90);
  return (FALL.top + 1.2) * ss(0, 9, front) * ss(108, 58, abs(a) + 4 * sin(b * 0.09)) * ss(168, 42, b) - 1.2;
};
const walls = (d, s) => {
  const x = off(canyonLine, d, s), al = NEAR.al, n = 1 + 0.16 * sin(al * 0.16 + (d - s) * 0.03) + 0.08 * sin(d * 0.41) * sin(s * 0.37);
  return 17 * n * ss(3.1, 8.6 + 0.8 * sin(al * 0.5), x) * ss(36, 14, x) * ss(0, 24, al) * ss(LC, LC - 24, al) - 0.8;
};
export const PATCHES = [
  { id: 'table', ...patch(-236, 380, -4, 570, 2.5, table) },
  { id: 'canyon', ...patch(14, -376, 226, -160, 1.6, walls, (d, s, m) => off(canyonLine, d, s) > 38 + m) },
  { id: 'shore', ...patch(-150, 136, 302, 408, 1.25, (d, s) => bank(waterAt(d, s), 0.55), (d, s, m) => abs(waterAt(d, s)) > 6 + m) },
  { id: 'tar', ...patch(-318, 62, -238, 144, 1.25, (d, s) => bank(tarAt(d, s), 0.4)) },
];

// ---- round hills with a flat top. Their height goes with the square of their width, so that one mesh, stretched, is right
// for all of them on this round ground (fern_scene.js)
export const HILL = 0.00085, hillShape = (t) => 1 - ss(0.12, 1, t);
const FIXED = [{ d: 400, s: -330, w: 170 }, { d: TREE.d, s: TREE.s, w: 150 }];
const CELL = 640;
export function places(r, site) {
  const { n0, w, side, m } = site, fixed = FIXED.map((h) => ({ ...h, H: HILL * h.w * h.w, n: site.near(h.d, h.s) })), cells = new Map();
  // the hill of a cell of the grid laid over the world (on the faces of a cube round it), or null
  function cell(f, i, j) {
    const key = (i + 40) + 100 * (j + 40) + 10000 * f; let h = cells.get(key); if (h !== undefined) return h;
    h = null; const rn = (k) => hashu(f + 8 * i, j, 900 + k) / 4294967296;
    if (rn(0) < 0.55) {
      const x = (i + 0.5 + 0.2 * (rn(1) - 0.5)) * CELL / r, y = (j + 0.5 + 0.2 * (rn(2) - 0.5)) * CELL / r;
      if (abs(x) < 1 && abs(y) < 1) {
        const l2 = 1 / (1 + x * x + y * y), l = sqrt(l2), Q = [0, 0, 0], a = f >> 1; Q[a] = f & 1 ? -l : l; Q[(a + 1) % 3] = x * l; Q[(a + 2) % 3] = y * l;
        const n = n0.clone().set(Q[0], Q[1], Q[2]), wide = 0.36 * CELL * l2 * (0.6 + 0.4 * rn(3));
        if (wide > 75 && n.dot(n0) < 0.98 && n.dot(m) < 0.99) h = { n, w: wide, H: HILL * wide * wide };
      }
    }
    cells.set(key, h); return h;
  }
  const faceOf = (x, y, z) => { const ax = abs(x), ay = abs(y), az = abs(z); return ax >= ay && ax >= az ? (x < 0 ? 1 : 0) : ay >= az ? (y < 0 ? 3 : 2) : z < 0 ? 5 : 4; };
  const rise = (h, x, y, z) => { const ex = x - h.n.x, ey = y - h.n.y, ez = z - h.n.z, t = sqrt(ex * ex + ey * ey + ez * ez) * r / h.w; return t < 1 ? h.H * hillShape(t) : 0; };
  // the ground's height over the ball along the unit direction (x, y, z)
  function land(x, y, z) {
    const c = x * n0.x + y * n0.y + z * n0.z;
    if (c > 0.985) {
      const d = (x * w.x + y * w.y + z * w.z) * r / c, s = (x * side.x + y * side.y + z * side.z) * r / c; let h = 0;
      for (const p of PATCHES) { const q = p.at(d, s); if (q > h) h = q; }
      for (const f of fixed) { const q = rise(f, x, y, z); if (q > h) h = q; }
      return h;
    }
    const f = faceOf(x, y, z), a = f >> 1, v0 = a === 0 ? x : a === 1 ? y : z, k = r / (abs(v0) * CELL), h = cell(f, floor((a === 0 ? y : a === 1 ? z : x) * k), floor((a === 0 ? z : a === 1 ? x : y) * k));
    return h ? rise(h, x, y, z) : 0;
  }
  // the hills within `far` metres of the direction n
  function hillsNear(n, far, out) {
    out.length = 0; for (const h of fixed) if (h.n.distanceTo(n) * r < far + h.w) out.push(h);
    const Q = [n.x, n.y, n.z];
    for (let f = 0; f < 6; f++) {
      const a = f >> 1, dm = Q[a] * (f & 1 ? -1 : 1); if (dm < 0.4) continue;
      const u = Q[(a + 1) % 3] / dm * r / CELL, v = Q[(a + 2) % 3] / dm * r / CELL, k = Math.ceil(far / CELL / (dm * dm)) + 1;
      for (let i = floor(u) - k; i <= u + k; i++) for (let j = floor(v) - k; j <= v + k; j++) { const h = abs(i) < 40 && abs(j) < 40 ? cell(f, i, j) : null; if (h && h.n.distanceTo(n) * r < far + h.w) out.push(h); }
    }
    return out;
  }
  // points that must lie on whole ground (no dell under them): [d, s]
  const whole = [];
  for (const p of PATCHES) for (let j = 0; j < p.ns; j += floor(16 / p.step)) for (let i = 0; i < p.nd; i += floor(16 / p.step)) { const k = i + j * p.nd; if (p.H[k] > -1) whole.push([p.d0 + i * p.step, p.s0 + j * p.step]); }
  for (const q of riverLine) whole.push(q);
  for (const c of [LAKE, POOL, ...TAR]) for (let k = 0; k < 12; k++) for (const e of [0.4, 0.9]) whole.push([c.d + c.R * e * cos(k * PI / 6), c.s + c.R * e * sin(k * PI / 6)]);
  for (const f of FIXED) for (let k = 0; k < 16; k++) for (const e of [0, 0.4, 0.7, 0.95]) whole.push([f.d + f.w * e * cos(k * PI / 8), f.s + f.w * e * sin(k * PI / 8)]);
  return { land, hillsNear, whole };
}
