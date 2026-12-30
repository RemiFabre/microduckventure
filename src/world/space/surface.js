import { O as TO } from '../terrain.js';
import { onRiver } from './rivers.js';

const QP = Math.PI / 4;
export const hashu = (a, b, c) => {
  let h = (Math.imul(a, 0x9E3779B1) + Math.imul(b, 0x85EBCA77) + Math.imul(c, 0xC2B2AE3D)) | 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
};
// the two sizes of cells for a world of radius r (metres): cells per face edge, how many cells hold a hollow
// (of 256), the smallest and largest footprint (as a part of the narrowest cell), depth / footprint from..to
export function lattice(r, o = {}) {
  const K1 = Math.max(3, Math.min(600, Math.round(1.5708 * r / (o.cell1 || 680))));
  const K2 = Math.max(8, Math.min(3000, Math.round(1.5708 * r / (o.cell2 || 130))));
  return {
    A: [K1, o.dens1 ?? 200, 0.16, 0.30], B: [K2, o.dens2 ?? 190, 0.12, 0.34],
    Q: [o.q0 ?? 0.16, o.q1 ?? 0.30, o.q2 ?? 0.14, o.q3 ?? 0.26], seed: o.seed || 1,
  };
}
const MG = [1.6, 1.35];   // how far a hollow keeps from its cell's edge, in footprints (big, small)

// the hollow of the cell that direction (x, y, z) falls in, at level l (0 big, 1 small): fills H and returns
// true, or returns false. H: mx, my, mz (the unit direction of its middle), a (footprint, metres), q (depth / footprint)
// (riv: the world's rivers of lava, or undefined: a hollow that would touch one is left out)
function hollow(x, y, z, P, q0, q1, l, r, seed, H, riv) {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let f, u, v;
  if (ax >= ay && ax >= az) { f = x > 0 ? 0 : 1; u = y / ax; v = z / ax; }
  else if (ay >= az) { f = y > 0 ? 2 : 3; u = x / ay; v = z / ay; }
  else { f = z > 0 ? 4 : 5; u = x / az; v = y / az; }
  const K = P[0], cw = 2 / K;
  const si = Math.min(K - 1, Math.max(0, Math.floor((Math.atan(u) / QP + 1) / cw))), ti = Math.min(K - 1, Math.max(0, Math.floor((Math.atan(v) / QP + 1) / cw)));
  const h = hashu(f + 8 * l + 64 * seed, si, ti);
  if ((h & 255) >= P[1]) return false;
  const k1 = (h >>> 8) & 1023, k2 = (h >>> 18) & 1023, k3 = h >>> 28;
  const a1 = k1 / 1023, a2 = k2 / 1023, a3 = k3 / 15;
  const sf = P[2] + (P[3] - P[2]) * a3, mg = MG[l] * sf * cw;
  const tu = Math.tan(QP * (-1 + si * cw + mg + a1 * (cw - 2 * mg))), tv = Math.tan(QP * (-1 + ti * cw + mg + a2 * (cw - 2 * mg)));
  let mx, my, mz;
  if (f < 2) { mx = f ? -1 : 1; my = tu; mz = tv; } else if (f < 4) { mx = tu; my = f === 3 ? -1 : 1; mz = tv; } else { mx = tu; my = tv; mz = f === 5 ? -1 : 1; }
  const il = 1 / Math.sqrt(mx * mx + my * my + mz * mz);
  H.mx = mx * il; H.my = my * il; H.mz = mz * il;
  H.a = sf * 0.555 * r * cw;
  H.q = q0 + (q1 - q0) * ((7 * k1 + 13 * k2) % 1023) / 1023;
  return !(riv && onRiver(riv, H.mx, H.my, H.mz, 1.3 * H.a + 9.05));
}
const H1 = {}, H2 = {};
// The hollow that the point of the ground in direction (x, y, z) from the world's centre lies in the cell of:
// big first, else small. Returns H (mx, my, mz, a, q) or null. (The caller still tests whether the point is
// inside the hollow itself.)
export function hollowAt(x, y, z, r, Lt, level) {
  if (level === 0) return hollow(x, y, z, Lt.A, Lt.Q[0], Lt.Q[1], 0, r, Lt.seed, H1, Lt.riv) ? H1 : null;
  if (!hollow(x, y, z, Lt.B, Lt.Q[2], Lt.Q[3], 1, r, Lt.seed, H2, Lt.riv)) return null;
  // a small one that would touch the big one of its own middle's cell is left out
  if (hollow(H2.mx, H2.my, H2.mz, Lt.A, Lt.Q[0], Lt.Q[1], 0, r, Lt.seed, H1, Lt.riv)) {
    const dx = H2.mx - H1.mx, dy = H2.my - H1.my, dz = H2.mz - H1.mz;
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) * r < H1.a * 1.4 + H2.a * 1.3) return null;
  }
  return H2;
}
// the second ball of a hollow: its radius, how far its centre is from the world's centre, and how far below
// that centre the hollow's rim lies
export function carve(a, q, r, out) {
  const d = q * a, rj = a * (1 + q * q) / (2 * q), D = r - d + rj;
  out.rj = rj; out.D = D; out.xr = (D * D + rj * rj - r * r) / (2 * D); out.d = d;
  return out;
}

// (o.cone: straight sides instead of a ball's, h: the height its tip would have; the bowl cuts the tip off. V.C = 0: a ball,
// else 1 + (the sides' run / their rise) squared, and Dm is the tip's distance from the world's centre)
export function volcano(r, m, o) {
  if (o.cone) {
    const Dm = r + o.h, K = r * Math.sin(o.foot / r) / (Dm - r * Math.cos(o.foot / r));
    return { mx: m.x, my: m.y, mz: m.z, C: 1 + K * K, Dm, Rm: 1, Dc: r + o.bottom + o.bowl, Rc: o.bowl, lake: r + o.bottom + o.lake, floor: r + o.bottom + o.lake, cmin: Math.cos(1.1 * o.foot / r), foot: o.foot };
  }
  const Dr = (2 * r * o.h + o.h * o.h) / (2 * (r + o.h - r * Math.cos(o.foot / r)));
  const Rm = o.round ? r + o.h - Dr : (o.foot * o.foot + o.h * o.h) / (2 * o.h), Dm = r + o.h - Rm, Dc = r + o.bottom + o.bowl;
  return { mx: m.x, my: m.y, mz: m.z, Dm, Rm, C: 0, Dc, Rc: o.bowl, lake: r + o.bottom + o.lake, floor: o.deep ? 0 : r + o.bottom + o.lake - (o.sink || 0),   // (deep: the bowl's own wall is the ground under the water: a lake to go down into)
     cmin: Math.cos(1.1 * o.foot / r), foot: o.foot };
}
// the radius of its lake (metres): where the lake's level meets the bowl
export function lakeRadius(V) {
  const a = (V.lake * V.lake - V.Rc * V.Rc + V.Dc * V.Dc) / (2 * V.Dc);
  return Math.sqrt(Math.max(V.lake * V.lake - a * a, 0));
}
// the volcano's surface along the unit direction (x, y, z), or 0 where it has none
export function volcanoR(x, y, z, V) {
  const ca = x * V.mx + y * V.my + z * V.mz; if (ca < V.cmin) return 0;
  let rho;
  if (V.C) { const K = Math.sqrt(V.C - 1); rho = K * V.Dm / (Math.sqrt(Math.max(0, 1 - ca * ca)) + K * ca); if (rho < V.Dm - V.foot / K) return 0; }
  else { const b = V.Dm * ca, h = b * b - V.Dm * V.Dm + V.Rm * V.Rm; if (h <= 0) return 0; rho = b + Math.sqrt(h); }
  const bc = V.Dc * ca, hc = bc * bc - V.Dc * V.Dc + V.Rc * V.Rc;
  if (hc > 0) { const sq = Math.sqrt(hc); if (rho > bc - sq && rho < bc + sq) rho = Math.max(bc - sq, V.floor); }   // in the bowl: its wall, or the lake
  return rho;
}

// how far from the world's centre the ground is, along the unit direction (x, y, z): r, less in a hollow, more
// on a volcano
export function radiusAt(x, y, z, r, Lt) {
  let b = radiusBase(x, y, z, r, Lt);
  if (Lt.land) { const h = Lt.land(x, y, z); if (h > 0 && r + h > b) b = r + h; }   // (hills of its own: Fernwood's, fern_places.js)
  if (Lt.volc) { const v = volcanoR(x, y, z, Lt.volc); if (v > b) return v; }
  return b;
}
const CR = {};
function radiusBase(x, y, z, r, Lt) {
  for (let l = 0; l < 2; l++) {
    const H = hollowAt(x, y, z, r, Lt, l); if (!H) continue;
    carve(H.a, H.q, r, CR);
    const cx = H.mx * CR.D, cy = H.my * CR.D, cz = H.mz * CR.D, ex = x * r - cx, ey = y * r - cy, ez = z * r - cz;
    if (ex * ex + ey * ey + ez * ez < CR.rj * CR.rj) { const b = x * cx + y * cy + z * cz; return b - Math.sqrt(Math.max(b * b - CR.D * CR.D + CR.rj * CR.rj, 0)); }
  }
  return r;
}

// ---------------------------------------------------------------- the height under the duck (the game's flat-world code asks)
// wd: { r, lat, cg (the world's centre in the game's coordinates, live) }, F: the frame. The returned function
// answers like the game's terrain(): the height at (x, z), with terrain.js's O filled (height, slope x, slope z, 1, 0).
export function createGround(wd, F, V3) {
  const v = new V3(), c = new V3(), q = new V3(), CV = {};
  return function ground(x, z) {
    const r = wd.r, cg = wd.cg, dx = x - cg.x, dz = z - cg.z, s2 = r * r - dx * dx - dz * dz, s = Math.sqrt(s2 > 1 ? s2 : 1);
    TO[0] = cg.y + s; TO[1] = -dx / s; TO[2] = -dz / s; TO[3] = 1; TO[4] = 0;
    // the same point, seen from the world's centre in the universe's axes
    F.dirToUniverse(v.set(dx, s, dz));
    const nx = v.x, ny = v.y, nz = v.z;
    for (let l = 0; l < 2; l++) {
      const H = hollowAt(nx, ny, nz, r, wd.lat, l);
      if (!H) continue;
      carve(H.a, H.q, r, CV);
      F.dirToGame(c.set(H.mx * CV.D, H.my * CV.D, H.mz * CV.D)).add(cg);   // the second ball's centre, in the game's coordinates
      const ex = x - c.x, ey = TO[0] - c.y, ez = z - c.z, hh = CV.rj * CV.rj - ex * ex - ez * ez;
      if (ex * ex + ey * ey + ez * ez < CV.rj * CV.rj && hh > 1e-6) {
        const sq = Math.sqrt(hh);
        TO[0] = c.y - sq; TO[1] = ex / sq; TO[2] = ez / sq;
        break;
      }
    }
    const land = wd.lat.land;
    if (land) {
      // hills given by their height along each direction from the world's middle: the height over (x, z), and its slopes
      const up = (ax, az) => {
        let h = 0;
        for (let k = 0; k < 2; k++) { const R = r + h, y = Math.sqrt(Math.max(R * R - ax * ax - az * az, 1)); F.dirToUniverse(v.set(ax, y, az)).multiplyScalar(1 / R); h = Math.max(0, land(v.x, v.y, v.z)); if (!k && !h) return 0; }
        return h;
      };
      const at = (h, ax, az) => cg.y + Math.sqrt(Math.max((r + h) * (r + h) - ax * ax - az * az, 1)), h = up(dx, dz), y = h > 0 ? at(h, dx, dz) : -1e30;
      if (y > TO[0]) { TO[0] = y; TO[1] = (at(up(dx + 0.4, dz), dx + 0.4, dz) - y) / 0.4; TO[2] = (at(up(dx, dz + 0.4), dx, dz + 0.4) - y) / 0.4; }
    }
    const V = wd.lat.volc;
    if (V) {
      // the volcano, cut by the same upright line: the mound's top side, the bowl's bottom side, the lake
      F.dirToGame(c.set(V.mx * V.Dm, V.my * V.Dm, V.mz * V.Dm)).add(cg);
      let ex = x - c.x, ez = z - c.z, hh = V.Rm * V.Rm - ex * ex - ez * ez, sq = 0, y = -1e30, sx = 0, sz = 0;
      if (V.C) {
        // the cone's side, where the upright line meets it: C (q . m)^2 = q . q, q counted from the tip
        F.dirToGame(q.set(V.mx, V.my, V.mz));
        const e = ex * q.x + ez * q.z, A = V.C * q.y * q.y - 1, B = V.C * e * q.y, h = B * B - A * (V.C * e * e - ex * ex - ez * ez);
        if (q.y > 0.9 && A > 0.05 && h > 0) { const d = -(B + Math.sqrt(h)) / A, s = V.C * (e + d * q.y), k = s * q.y - d; y = c.y + d; sx = (ex - s * q.x) / k; sz = (ez - s * q.z) / k; }
      } else if (hh > 1) { sq = Math.sqrt(hh); y = c.y + sq; sx = -ex / sq; sz = -ez / sq; }
      {
        if (y > TO[0]) {
          F.dirToGame(c.set(V.mx * V.Dc, V.my * V.Dc, V.mz * V.Dc)).add(cg);
          ex = x - c.x; ez = z - c.z; hh = V.Rc * V.Rc - ex * ex - ez * ez;
          if (hh > 1) {
            sq = Math.sqrt(hh);
            if (y > c.y - sq && y < c.y + sq) {
              y = c.y - sq; sx = ex / sq; sz = ez / sq;
              const l2 = V.floor * V.floor - dx * dx - dz * dz, yl = cg.y + Math.sqrt(l2 > 1 ? l2 : 1);
              if (y < yl) { y = yl; sx = -dx / (yl - cg.y); sz = -dz / (yl - cg.y); }
            }
          }
          if (y > TO[0]) { TO[0] = y; TO[1] = sx; TO[2] = sz; }
        }
      }
    }
    return TO[0];
  };
}

// ---------------------------------------------------------------- the same, for the picture
export const SURF_GLSL = /* glsl */`
uniform vec4 uCrA;      // big hollows: cells per face edge, how many cells hold one (of 256), smallest and largest footprint
uniform vec4 uCrB;      // small hollows, the same
uniform vec4 uCrQ;      // depth / footprint: big from x to y, small from z to w
uniform float uSeed;
const float QP = .78539816;
uint hashu(uint a, uint b, uint c) {
  uint h = a * 0x9E3779B1u + b * 0x85EBCA77u + c * 0xC2B2AE3Du;
  h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 12; h *= 0x297A2D39u; h ^= h >> 15;
  return h;
}
// the hollow of the cell that direction n falls in, at level l: m = the unit direction of its middle,
// aq = footprint (metres) and depth / footprint
bool hollow(vec3 n, vec4 P, vec2 Q, int l, float r, out vec3 m, out vec2 aq) {
  vec3 an = abs(n); int f; float u, v;
  if (an.x >= an.y && an.x >= an.z) { f = n.x > 0. ? 0 : 1; u = n.y / an.x; v = n.z / an.x; }
  else if (an.y >= an.z) { f = n.y > 0. ? 2 : 3; u = n.x / an.y; v = n.z / an.y; }
  else { f = n.z > 0. ? 4 : 5; u = n.x / an.z; v = n.y / an.z; }
  float K = P.x, cw = 2. / K;
  float si = clamp(floor((atan(u) / QP + 1.) / cw), 0., K - 1.), ti = clamp(floor((atan(v) / QP + 1.) / cw), 0., K - 1.);
  uint h = hashu(uint(f + 8 * l) + 64u * uint(uSeed), uint(si), uint(ti));
  if (float(h & 255u) >= P.y) return false;
  uint k1 = (h >> 8) & 1023u, k2 = (h >> 18) & 1023u, k3 = h >> 28;
  float a1 = float(k1) / 1023., a2 = float(k2) / 1023., a3 = float(k3) / 15.;
  float sf = P.z + (P.w - P.z) * a3, mg = (l == 0 ? 1.6 : 1.35) * sf * cw;
  float tu = tan(QP * (-1. + si * cw + mg + a1 * (cw - 2. * mg))), tv = tan(QP * (-1. + ti * cw + mg + a2 * (cw - 2. * mg)));
  m = normalize(f < 2 ? vec3(f == 0 ? 1. : -1., tu, tv) : f < 4 ? vec3(tu, f == 2 ? 1. : -1., tv) : vec3(tu, tv, f == 4 ? 1. : -1.));
  aq = vec2(sf * .555 * r * cw, Q.x + (Q.y - Q.x) * float((7u * k1 + 13u * k2) % 1023u) / 1023.);
  return !onRiver(m, 1.3 * aq.x + 9.05, r);
}
// big first, else small (a small one that would touch the big one of its own middle's cell is left out)
bool hollowAt(vec3 n, int level, float r, out vec3 m, out vec2 aq) {
  if (level == 0) return hollow(n, uCrA, uCrQ.xy, 0, r, m, aq);
  if (!hollow(n, uCrB, uCrQ.zw, 1, r, m, aq)) return false;
  vec3 mb; vec2 ab;
  if (hollow(m, uCrA, uCrQ.xy, 0, r, mb, ab) && distance(m, mb) * r < ab.x * 1.4 + aq.x * 1.3) return false;
  return true;
}
// the second ball of a hollow: x = its radius, y = how far its centre is from the world's, z = how far below
// that centre the rim lies, w = the hollow's depth
vec4 carve(vec2 aq, float r) {
  float d = aq.y * aq.x, rj = aq.x * (1. + aq.y * aq.y) / (2. * aq.y), D = r - d + rj;
  return vec4(rj, D, (D * D + rj * rj - r * r) / (2. * D), d);
}
`;
