// ============================================================================
// The T-rex of Fernwood, 7 m tall, drawn by code with fern_kit.js. It looks along -z.
// rex(): parts 1, 2 the legs, 3 the arms, 5 the neck and head (about NECK), 6 the tail.
// rexJaw(): the lower jaw, a shape of its own: its origin is the hinge (HINGE, in the body's axes), so that it opens at
// the back of the mouth wherever the neck takes the head (fern_scene.js).
// ============================================================================
import * as THREE from 'three';
import { kit } from './fern_kit.js';

const { sin, cos, PI, abs, min, max, sign, pow, hypot } = Math, TAU = 2 * PI;
export const NECK = [0, 5.1, -2.0], HINGE = [0, 6.22, -3.45];
const SKIN = [0.40, 0.185, 0.075], BACK = [0.125, 0.062, 0.036], BELLY = [0.64, 0.48, 0.29], RIDGE = [0.13, 0.066, 0.042], CLAW = [0.10, 0.085, 0.07];
const TOOTH = [0.96, 0.93, 0.84], MOUTH = [0.045, 0.012, 0.012], TONGUE = [0.12, 0.028, 0.03], LIP = [0.10, 0.045, 0.032], DARK = [0.012, 0.011, 0.012], IRIS = [0.90, 0.48, 0.05];

const st = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, mix = (a, b, k) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k);
// rough skin: lumps of two sizes, about -1..1
const lumps = (x, y, z) => 0.6 * sin(x * 17 + 2 * sin(z * 7)) * sin(y * 19 + 1.7 * sin(x * 9)) * sin(z * 18 + 1.3 * sin(y * 11)) + 0.4 * sin(x * 37 + y * 11) * sin(y * 35 - z * 13) * sin(z * 39 + x * 7);
// darker along the back, lighter under the belly, a few faint bands across
const coat = (n, p) => {
  const band = st(0.35, 0.9, sin(p.z * 3.1 + 0.9 * sin(p.x * 2.2 + p.y))) * st(-0.25, 0.35, n.y);
  const low = n.y + (p.z < -1 ? 0.6 * min(0, n.z || 0) : 0);   // (the throat and the chest are light in front too)
  return mix(mix(SKIN, BACK, min(1, 0.95 * st(0, 0.8, n.y) + 0.4 * band)), BELLY, st(-0.2, -0.75, low));
};
const leg = (n) => mix(SKIN, BACK, 0.7 * st(0.1, 0.9, n.y));

// a smooth line through rows [z, a, b, ...], z going down
function through(rows) {
  const n = rows.length, slope = (i, j) => { const a = rows[max(0, i - 1)], b = rows[min(n - 1, i + 1)]; return (b[j] - a[j]) / (b[0] - a[0]); };
  return (z) => {
    let i = 0; while (i < n - 2 && z < rows[i + 1][0]) i++;
    const A = rows[i], B = rows[i + 1], h = B[0] - A[0], t = min(1, max(0, (z - A[0]) / h)), t2 = t * t, t3 = t2 * t;
    return A.map((_, j) => (j ? (2 * t3 - 3 * t2 + 1) * A[j] + (t3 - 2 * t2 + t) * h * slope(i, j) + (3 * t2 - 2 * t3) * B[j] + (t3 - t2) * h * slope(i + 1, j) : z));
  };
}
// a boxy tube along z from z0 to z1, blunt at z1: at(z) gives [z, top, bottom, half width, how much narrower at the top];
// mid: the height, 0 to 1, its tip closes to; push(x, y, z, side, up): how far the skin stands out there
function boxy(at, z0, z1, round, sharp, mid, nz, nu, push) {
  const P = [], I = [], G = new THREE.BufferGeometry();
  const ring = (z) => { const [, top, bot, w, taper] = at(z), k = max(0, 1 - (z - z1) / round), f = pow(max(0, 1 - k * k * k), 1 / 2.4), c = bot + mid * (top - bot); return { top: c + (top - c) * f, bot: c + (bot - c) * f, w: w * f, taper }; };
  for (let i = 0; i <= nz; i++) {
    const t = i / nz, z = z0 + (z1 - z0) * (1 - pow(1 - t, 1.35)), o = ring(z);   // (closer rings at the snout)
    for (let j = 0; j < nu; j++) {
      const a = (j + 0.5) / nu * TAU, C = cos(a), S = sin(a), cx = sign(C) * pow(abs(C), sharp), cy = sign(S) * pow(abs(S), sharp), l = hypot(cx, cy);
      const x = o.w * cx * (1 - o.taper * st(-0.3, 1, cy)), y = (o.top + o.bot) / 2 + (o.top - o.bot) / 2 * cy, e = o.w > 0.02 ? push(x, y, z, cx / l, cy / l) : 0; P.push(x + e * cx / l, y + e * cy / l, z);
    }
  }
  for (let i = 0; i < nz; i++) for (let j = 0; j < nu; j++) { const a = i * nu + j, b = i * nu + (j + 1) % nu; I.push(a, a + nu, b, b, a + nu, b + nu); }
  G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setIndex(I); G.computeVertexNormals(); return { G, ring };
}
// places along the edge of a mouth, `gap` apart, from z0 round the snout's tip (one side): [x, y, z]
function along(ring, edge, z0, z1, k, gap) {
  const out = []; let p = null, s = 0;
  for (let i = 0; i <= 600; i++) { const z = z0 + (z1 - z0) * i / 600, o = ring(z), q = [o.w * k, o[edge], z]; if (p) { s += hypot(q[0] - p[0], q[2] - p[2]); if (s >= gap) { s = 0; if (q[0] > gap * 0.3) out.push(q); } } p = q; }
  return out;
}

// a thick smooth neck through [y, z, radius]...
function tube(B, line) {
  const at = through(line.map((q, i) => [-i, ...q])), n = 16, nu = 30, P = [], I = [], G = new THREE.BufferGeometry();
  for (let i = 0; i <= n; i++) {
    const k = -i / n * (line.length - 1), [, y, z, r] = at(k), a = at(min(0, k + 0.05)), b = at(max(1 - line.length, k - 0.05)), l = hypot(b[1] - a[1], b[2] - a[2]), uy = (a[2] - b[2]) / l, uz = (b[1] - a[1]) / l;   // (u: up, across the neck)
    for (let j = 0; j < nu; j++) { const t = j / nu * TAU, x = r * 0.94 * cos(t), h = r * sin(t), e = 1 + 0.014 * lumps(x, y + h * uy, z + h * uz); P.push(x * e, y + h * uy * e, z + h * uz * e); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < nu; j++) { const a = i * nu + j, b = i * nu + (j + 1) % nu; I.push(a, a + nu, b, b, a + nu, b + nu); }
  G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setIndex(I); G.computeVertexNormals(); B.add(G, coat, 1);
}

//                      z     top   lip   wide  narrower at the top
const HEAD = through([[-2.3, 6.95, 5.75, 0.62, 0.2], [-2.8, 7.30, 5.62, 0.84, 0.2], [-3.3, 7.50, 5.66, 0.97, 0.22], [-3.7, 7.55, 5.98, 0.96, 0.24], [-4.05, 7.47, 6.24, 0.84, 0.24], [-4.45, 7.24, 6.22, 0.67, 0.26],
  [-4.9, 7.10, 6.15, 0.60, 0.30], [-5.35, 7.06, 6.17, 0.57, 0.32], [-5.7, 6.98, 6.24, 0.53, 0.34], [-6.1, 6.84, 6.30, 0.48, 0.34]]);
const JAW = through([[-3.1, 6.30, 5.50, 0.70, 0], [-3.6, 6.30, 5.34, 0.77, 0], [-4.05, 6.42, 5.36, 0.72, 0], [-4.5, 6.41, 5.45, 0.60, 0], [-5.0, 6.34, 5.52, 0.535, 0], [-5.5, 6.36, 5.55, 0.50, 0], [-5.95, 6.44, 5.60, 0.45, 0]]);   // (its edge goes up inside the upper lip)
const TIP = -6.02, CHIN = -5.94;

export function rex() {
  const B = kit();
  B.egg(0, 4.35, 0.25, 1.22, 1.38, 2.05, coat, 1, 22, 14, 0.16); B.egg(0, 4.75, -1.45, 1.05, 1.18, 1.35, coat, 1, 18, 12, 0.35);
  [-1, 1].forEach((s, i) => {
    B.part(i + 1, s * 0.95, 4.1, 0.5);
    B.egg(s * 1.05, 3.55, 0.45, 0.68, 1.35, 1.0, leg, 1, 16, 11, -0.2); B.egg(s * 1.1, 2.78, 0.12, 0.565, 0.6, 0.58, SKIN, 1, 12, 8); B.limb([s * 1.1, 2.8, 0.1], [s * 1.1, 1.45, 0.95], 0.56, 0.34, SKIN, 1, 10); B.egg(s * 1.1, 1.42, 0.96, 0.34, 0.34, 0.34, SKIN, 1, 8, 6);
    B.limb([s * 1.1, 1.45, 0.95], [s * 1.1, 0.25, 0.3], 0.33, 0.30, SKIN, 1, 9); B.egg(s * 1.1, 0.2, 0.0, 0.45, 0.22, 0.62, SKIN, 1, 10, 6);
    for (const t of [-0.34, 0, 0.34]) { B.egg(s * 1.1 + t, 0.15, -0.55, 0.17, 0.16, 0.34, SKIN, 1, 7, 5); B.egg(s * 1.1 + t, 0.12, -0.86, 0.09, 0.09, 0.15, CLAW, 0, 6, 4); }
  });
  B.part(3, 0, 4.4, -2.1);
  for (const s of [-1, 1]) { B.limb([s * 0.85, 4.45, -2.15], [s * 0.95, 3.85, -2.6], 0.2, 0.15, SKIN, 1, 7); B.limb([s * 0.95, 3.85, -2.6], [s * 0.8, 3.75, -3.0], 0.14, 0.10, SKIN, 1, 6); for (const t of [-0.07, 0.07]) B.egg(s * 0.8 + t, 3.72, -3.08, 0.05, 0.05, 0.1, CLAW, 0, 5, 4); }
  B.part(6, 0, 4.4, 1.7);
  const tail = [[0, 4.35, 1.3, 1.12], [0, 4.3, 3.2, 0.78], [0, 4.45, 5.2, 0.46], [0, 4.8, 7.0, 0.22], [0, 5.2, 8.6, 0.05]];
  for (let i = 0; i < 4; i++) { const a = tail[i], b = tail[i + 1]; B.limb(a, b, a[3], b[3], coat, 1, 13); if (i < 3) B.egg(b[0], b[1], b[2], b[3], b[3], b[3], coat, 1, 12, 7); }

  // the neck: short and thick
  B.part(5, ...NECK);
  tube(B, [[4.55, -0.95, 1.0], [5.05, -1.6, 1.06], [5.6, -2.15, 1.0], [6.1, -2.6, 0.93], [6.45, -3.0, 0.86], [6.6, -3.4, 0.7]]);
  // the skull: wide behind the eyes, then a long deep snout; a hollow in front of each eye, heavy cheeks
  const { G, ring } = boxy(HEAD, -2.3, TIP, 0.42, 0.62, 0.12, 50, 46, (x, y, z, side, up) => {
    const hollow = -0.075 * pow(abs(side), 2) * st(0.42, 0, hypot((z + 4.72) * 0.8, y - 6.78)), cheek = 0.05 * abs(side) * st(0.6, 0, hypot(z + 3.45, y - 6.45)), rough = up > -0.6 ? 0.020 + 0.016 * st(0.2, 0.9, up) : 0.006;
    return hollow + cheek + rough * lumps(x, y, z);
  });
  const lipAt = (z) => ring(z).bot, mouthOf = (p) => p.z < -3.98;
  B.add(G, (n, p) => {
    const low = lipAt(p.z);
    if (mouthOf(p) && n.y < -0.55 && p.y < low + 0.12) return MOUTH;
    const c = mix(coat({ y: n.y * 0.9 + 0.12 }, { x: 0, y: 0, z: p.z * 1.4 }), RIDGE, 0.35 * st(0.1, -0.7, lumps(p.x, p.y, p.z)) + 0.25 * st(0.35, 0.1, hypot((p.z + 4.72) * 0.8, p.y - 6.78)));
    return mouthOf(p) ? mix(c, LIP, 0.8 * st(0.13, 0.04, p.y - low)) : c;
  }, 1);
  // how far out the skin is at (y, z)
  const skinX = (y, z) => { const o = ring(z), cy = (y - (o.top + o.bot) / 2) / ((o.top - o.bot) / 2); return o.w * pow(max(0, 1 - pow(abs(cy), 2 / 0.62)), 0.31) * (1 - o.taper * st(-0.3, 1, cy)); };
  for (const s of [-1, 1]) {
    // a small eye, deep under a bony ridge that comes down towards the snout
    const ez = -4.17, ey = 7.06, ex = skinX(ey, ez);
    B.egg(s * (ex - 0.045), ey, ez, 0.10, 0.125, 0.17, RIDGE, 7, 12, 8); B.egg(s * (ex - 0.005), ey - 0.005, ez - 0.03, 0.075, 0.082, 0.092, IRIS, 0, 14, 10); B.egg(s * (ex + 0.045), ey, ez - 0.06, 0.034, 0.052, 0.036, DARK, 0, 10, 8);
    const brow = [[0.57, 7.35, -3.60, 0.09], [0.635, 7.30, -3.88, 0.125], [0.61, 7.19, -4.18, 0.115], [0.49, 7.07, -4.48, 0.075]];
    brow.forEach((b, i) => { B.egg(s * b[0], b[1], b[2], b[3], b[3] * 0.85, b[3] * 1.25, RIDGE, 7, 10, 7); if (i) { const a = brow[i - 1]; B.limb([s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]], a[3] * 0.92, b[3] * 0.92, RIDGE, 7, 9); } });
    // a small nostril at the tip
    B.egg(s * 0.245, 6.77, -5.82, 0.095, 0.075, 0.105, BACK, 1, 10, 7); B.egg(s * 0.285, 6.775, -5.865, 0.058, 0.042, 0.066, DARK, 7, 9, 6);
    // knobs along the top of the snout
    for (let k = 0; k < 7; k++) { const z = -4.62 - k * 0.17, y = ring(z).top; B.egg(s * (0.20 - 0.008 * k), y - 0.03, z, 0.075 - 0.005 * k, 0.065, 0.085, BACK, 7, 7, 5); }
    // the upper teeth, small and pointed, over the lower jaw's side
    along(ring, 'bot', -4.02, TIP, 0.90, 0.135).forEach(([x, y, z], k) => { const l = (0.135 + 0.035 * sin(k * 2.3)) * (0.75 + 0.25 * st(-4.0, -4.5, z)); B.limb([s * x, y + 0.07, z], [s * x * 0.985, y - l, z + 0.025], 0.05, 0.004, TOOTH, 0, 7); });
  }
  return B.done();
}

export function rexJaw() {
  const B = kit(), { G, ring } = boxy(JAW, -3.1, CHIN, 0.40, 0.60, 0.94, 42, 40, (x, y, z, side, up) => (up < 0.6 ? 0.016 * lumps(x, y, z) : 0));
  B.add(G, (n, p) => {
    if (n.y > 0.55 && p.y > ring(p.z).top - 0.14) return MOUTH;
    const c = mix(mix(SKIN, BELLY, st(0.15, -0.8, n.y)), RIDGE, 0.3 * st(0.1, -0.7, lumps(p.x, p.y, p.z)));
    return mix(c, LIP, 0.6 * st(0.12, 0.03, ring(p.z).top - p.y));
  }, 1);
  B.egg(0, 6.36, -4.35, 0.20, 0.07, 0.55, TONGUE, 1, 12, 7);   // deep inside: seen only when it roars
  for (const s of [-1, 1]) along(ring, 'top', -4.2, CHIN, 0.72, 0.15).forEach(([x, y, z], k) => B.limb([s * x, y - 0.05, z], [s * x * 0.98, y + 0.10 + 0.03 * sin(k * 1.9), z + 0.02], 0.048, 0.004, TOOTH, 0, 7));
  return B.done().translate(-HINGE[0], -HINGE[1], -HINGE[2]);
}
