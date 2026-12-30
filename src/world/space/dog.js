const { sqrt, min, max, abs, hypot, sin, cos, exp, floor } = Math;

// ---- the blobs. E: a stretched ball [x, y, z, rx, ry, rz, cos, sin of its yaw, k]; L: a limb [a, b, ra, rb, k];
// k: over what distance it melts into what is already there
const E = [], L = [];
const ball = (x, y, z, rx, ry, rz, yaw = 0, k = 0.09) => E.push([x, y, z, rx, ry, rz, cos(yaw), sin(yaw), k]);
const limb = (a, b, ra, rb, k = 0.09) => L.push([...a, ...b, ra, rb, k]);
// the trunk: it lies on its belly, hips rolled a little onto its left; the withers are its highest point
ball(0, 0.33, 0.66, 0.52, 0.49, 0.64, 0, 0.16);   // chest
ball(0, 0.57, 0.72, 0.30, 0.22, 0.42, 0, 0.16);   // withers
ball(0.02, 0.30, -0.08, 0.48, 0.43, 0.70, 0, 0.16);  // belly
ball(0.07, 0.32, -0.80, 0.52, 0.46, 0.54, 0, 0.16);  // hips
limb([0, 0.60, 0.60], [0.05, 0.60, -0.80], 0.17, 0.17, 0.16);   // the line of the back
// hind legs: the right thigh lies against the flank, its foot forward along the body; the left is tucked under
ball(0.45, 0.28, -0.70, 0.30, 0.37, 0.50, 0.2, 0.06);
limb([0.66, 0.13, -0.58], [0.76, 0.085, 0.14], 0.125, 0.095, 0.05); ball(0.77, 0.075, 0.24, 0.125, 0.085, 0.18, 0, 0.04);
ball(-0.40, 0.19, -0.76, 0.25, 0.26, 0.42, -0.2, 0.06);
limb([-0.54, 0.10, -0.52], [-0.62, 0.075, -0.04], 0.11, 0.09, 0.05);
// shoulders, and the forelegs stretched out in front, a paw on each side of the muzzle
for (const s of [-1, 1]) {
  ball(s * 0.36, 0.30, 0.98, 0.25, 0.36, 0.36, 0, 0.07);
  limb([s * 0.40, 0.15, 1.16], [s * 0.37, 0.105, 2.02], 0.15, 0.115, 0.05);
  ball(s * 0.37, 0.09, 2.13, 0.155, 0.095, 0.215, 0, 0.04);
}
// the neck slopes down to the head, which rests between the paws
limb([0, 0.52, 1.02], [0, 0.45, 1.50], 0.34, 0.29, 0.12);
ball(0, 0.43, 1.76, 0.33, 0.30, 0.33, 0, 0.07);            // skull
ball(0, 0.30, 2.15, 0.165, 0.145, 0.31, 0, 0.05);         // muzzle
ball(0, 0.39, 1.98, 0.18, 0.13, 0.17, 0, 0.06);            // the bridge between the eyes
ball(0, 0.335, 2.445, 0.078, 0.064, 0.058, 0, 0.025);     // nose
for (const s of [-1, 1]) {
  ball(s * 0.365, 0.31, 1.72, 0.095, 0.27, 0.215, s * 0.25, 0.04);     // ears, hanging
  ball(s * 0.11, 0.235, 2.26, 0.10, 0.09, 0.175, 0, 0.04);             // flews
  ball(s * 0.15, 0.525, 1.93, 0.075, 0.04, 0.065, 0, 0.03);            // brows
}
// the tail: a plume, curled round to its right
limb([0.14, 0.27, -1.22], [0.64, 0.17, -1.66], 0.21, 0.19);
limb([0.64, 0.17, -1.66], [1.18, 0.14, -1.52], 0.19, 0.15);
limb([1.18, 0.14, -1.52], [1.50, 0.12, -1.12], 0.15, 0.06);

export const DOG = { lo: [-0.98, -0.12, -1.98], hi: [1.74, 0.96, 2.62] };
// a soft minimum: two blobs melt together over a distance k
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };

// how far (x, y, z) is from the dog's skin (below 0: inside); close to exact near the skin
export function dogD(x, y, z) {
  let d = 1e9;
  for (let i = 0; i < E.length; i++) {
    const e = E[i], dx = x - e[0], py = (y - e[1]) / e[4], dz = z - e[2];
    const px = (e[6] * dx - e[7] * dz) / e[3], pz = (e[7] * dx + e[6] * dz) / e[5];
    const k0 = sqrt(px * px + py * py + pz * pz);
    let v;
    if (k0 < 1e-6) v = -min(e[3], e[4], e[5]);
    else { const qx = px / e[3], qy = py / e[4], qz = pz / e[5]; v = k0 * (k0 - 1) / sqrt(qx * qx + qy * qy + qz * qz); }
    d = smin(d, v, e[8]);
  }
  for (let i = 0; i < L.length; i++) {
    const l = L[i], bx = l[3] - l[0], by = l[4] - l[1], bz = l[5] - l[2], px = x - l[0], py = y - l[1], pz = z - l[2];
    let h = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); h = h < 0 ? 0 : h > 1 ? 1 : h;
    const v = hypot(px - bx * h, py - by * h, pz - bz * h) - (l[6] + (l[7] - l[6]) * h);
    d = smin(d, v, l[8]);
  }
  return d;
}
// how much a point of the skin rises and falls with its breath (0..1): the chest, less the belly
export const breathW = (x, y, z) => { const a = (z - 0.45) / 0.85, b = x / 0.7, c = (y - 0.35) / 0.5; return exp(-(a * a + b * b + c * c) * 1.2) * (y > 0.02 ? 1 : 0); };

// the top of the dog over (x, z): the height of its skin, or -1 where there is no dog
export function dogTop(x, z) {
  if (x < DOG.lo[0] || x > DOG.hi[0] || z < DOG.lo[2] || z > DOG.hi[2]) return -1;
  let y = DOG.hi[1] + 0.05;
  for (let i = 0; i < 40; i++) {
    const d = dogD(x, y, z); if (d < 0.002) return y;
    y -= max(d * 0.9, 0.004); if (y < 0) return -1;
  }
  return y;
}

export function meshTop(M, cell = 0.04, B = DOG) {
  const P = M.pos, I = M.idx, lo = B.lo, nx = Math.ceil((B.hi[0] - lo[0]) / cell) + 1, nz = Math.ceil((B.hi[2] - lo[2]) / cell) + 1;
  const box = (t, f) => {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const i0 = max(0, floor((min(P[a], P[b], P[c]) - lo[0]) / cell)), i1 = min(nx - 1, floor((max(P[a], P[b], P[c]) - lo[0]) / cell));
    const k0 = max(0, floor((min(P[a + 2], P[b + 2], P[c + 2]) - lo[2]) / cell)), k1 = min(nz - 1, floor((max(P[a + 2], P[b + 2], P[c + 2]) - lo[2]) / cell));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) f(i + nx * k);
  };
  const start = new Int32Array(nx * nz + 1);
  for (let t = 0; t < I.length; t += 3) box(t, (o) => start[o + 1]++);
  for (let o = 0; o < nx * nz; o++) start[o + 1] += start[o];
  const fill = start.slice(0, nx * nz), list = new Int32Array(start[nx * nz]);
  for (let t = 0; t < I.length; t += 3) box(t, (o) => { list[fill[o]++] = t; });
  return (x, z) => {
    const i = floor((x - lo[0]) / cell), k = floor((z - lo[2]) / cell);
    if (i < 0 || k < 0 || i >= nx || k >= nz) return -1;
    let y = -1;
    for (let j = start[i + nx * k], e = start[i + nx * k + 1]; j < e; j++) {
      const t = list[j], a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[c], cz = P[c + 2];
      const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (abs(den) < 1e-12) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, l3 = 1 - l1 - l2;
      if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
      const h = l1 * P[a + 1] + l2 * P[b + 1] + l3 * P[c + 1]; if (h > y) y = h;
    }
    return y;
  };
}

// ---- the mesh. makeMesher(cell, D, B) -> { step(): does one slab, true when all is done; done(): { pos, nrm, idx } }
// (D: the shape, a distance below 0 inside; B: its box { lo, hi }. The sleeper by default; other shapes pass their own.)
export function makeMesher(cell = 0.04, D = dogD, B = DOG) {
  const lo = B.lo, n = [0, 1, 2].map((a) => Math.ceil((B.hi[a] - lo[a]) / cell)), [nx, ny, nz] = n;
  const sx = nx + 1, sy = ny + 1, plane = sx * sy, F = new Float32Array(plane * (nz + 1));
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  let kz = 0;   // the next plane of corners to work out
  const cellV = (i, j, k) => vid[i + nx * (j + ny * k)];
  function slab(k) {   // the cubes between planes k and k + 1: one corner each where the skin crosses
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = i + sx * j + plane * k; let m = 0, c = 0, X = 0, Y = 0, Z = 0;
      const f = [F[o], F[o + 1], F[o + sx], F[o + sx + 1], F[o + plane], F[o + plane + 1], F[o + plane + sx], F[o + plane + sx + 1]];
      for (let q = 0; q < 8; q++) if (f[q] < 0) m |= 1 << q;
      if (m === 0 || m === 255) continue;
      for (const [a, b] of EDGES) {
        if (((m >> a) & 1) === ((m >> b) & 1)) continue;
        const t = f[a] / (f[a] - f[b]);
        X += (a & 1) + t * ((b & 1) - (a & 1)); Y += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); Z += (a >> 2) + t * ((b >> 2) - (a >> 2)); c++;
      }
      vid[i + nx * (j + ny * k)] = pos.length / 3;
      pos.push(lo[0] + (i + X / c) * cell, lo[1] + (j + Y / c) * cell, lo[2] + (k + Z / c) * cell);
    }
  }
  function quads(k) {   // the faces round the grid edges that leave the corners of plane k (cubes up to slab k are known)
    const q = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
    for (let j = 1; j < ny; j++) for (let i = 1; i < nx; i++) {
      const o = i + sx * j + plane * k, s = F[o] < 0;
      if (k >= 1 && k < nz) {
        if (s !== (F[o + 1] < 0)) q(cellV(i, j - 1, k - 1), cellV(i, j, k - 1), cellV(i, j, k), cellV(i, j - 1, k), !s);         // an edge along x
        if (s !== (F[o + sx] < 0)) q(cellV(i - 1, j, k - 1), cellV(i - 1, j, k), cellV(i, j, k), cellV(i, j, k - 1), !s);        // along y
      }
      if (k >= 1 && s !== (F[o - plane] < 0)) q(cellV(i - 1, j - 1, k - 1), cellV(i, j - 1, k - 1), cellV(i, j, k - 1), cellV(i - 1, j, k - 1), s);    // along z, from plane k - 1
    }
  }
  return {
    planes: nz + 1,
    step() {
      if (kz > nz) return true;
      const z = lo[2] + kz * cell;
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) F[i + sx * j + plane * kz] = D(lo[0] + i * cell, lo[1] + j * cell, z);
      if (kz >= 1) slab(kz - 1);
      if (kz >= 2) quads(kz - 1);
      kz++;
      return kz > nz;
    },
    done() {
      const P = new Float32Array(pos), N = new Float32Array(pos.length), e = 0.01;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        const gx = D(x + e, y, z) - D(x - e, y, z), gy = D(x, y + e, z) - D(x, y - e, z), gz = D(x, y, z + e) - D(x, y, z - e), l = hypot(gx, gy, gz) || 1;
        N[i] = gx / l; N[i + 1] = gy / l; N[i + 2] = gz / l;
      }
      return { pos: P, nrm: N, idx: P.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
    },
  };
}
const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
