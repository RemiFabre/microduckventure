import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, O as TO, WORLD, deltaW } from '../world/terrain.js';
import { biome } from '../world/land/biome.js';
import { ihash, sin, cos, min, max, abs, floor, hypot, atan2, PI, TAU, damp, clamp, sstep } from '../core/math.js';

const POOL = 24, CELL = 128, MASK = WORLD / CELL - 1, WIN = 2, GRID = 8;   // cells within WIN of the duck's own are looked at
const TOP = 600, SEEN = 40;
const RARE = 0.05, UNCOMMON = 0.13, COMMON = 0.34;                         // the share of the cells of dry land that ask for each

// ---------------------------------------------------------------- the cast
// size: scale of the model; r: room it takes and its shadow; far: drawn to here; n: how many together; go / run: metres
// a second; step: radians of leg per metre; leg: how far the legs swing; tilt: how much it leans with the ground;
// shy: it moves off when the duck is nearer than this; low: the lowest ground it walks on
const FLAT = 0.36;
export const CREATURES = [
  { id: 'rabbit', name: 'Rabbit', rarity: 'common', how: 'Hops about the green islands', size: 1.25, r: 0.4, far: 130, n: [2, 4], go: 1.6, run: 6, step: 5, leg: 0.5, tilt: 0.8, hop: 0.34, shy: 5, low: 2,
    lives: (h, s, b) => b[0] > 0.6 && h > 5 && h < 70 && s < FLAT, icon: 'M9.5 10C6 5 7 2 8.500 2.500S11 6 11 9.500M13 9.500c0-3.500 1-6.500 2.500-7S18 5 14.500 10M12 9.500a5 5 0 1 0 .01 0zM10 14v.01M14 14v.01M12 16.500v1' },
  { id: 'sheep', name: 'Sheep', rarity: 'common', how: 'Grazes on grass, in small flocks', size: 1.2, r: 0.75, far: 160, n: [2, 5], go: 0.8, run: 3, step: 3.4, leg: 0.45, tilt: 0.9, shy: 0, low: 2,
    lives: (h, s, b) => ((b[0] > 0.6 && h < 80) || (b[1] > 0.6 && h < 95)) && h > 6 && s < FLAT, icon: 'M7 15a3 3 0 0 1-1-5.800A3.500 3.500 0 0 1 11 6a3.500 3.500 0 0 1 5.500 2A3.500 3.500 0 0 1 16 15zM8.500 15v5M14.500 15v5M17 8.500c3-1 4.500.5 4.500 2.500s-2 3-4 2' },
  { id: 'crab', name: 'Crab', rarity: 'uncommon', how: 'Walks sideways along warm beaches', size: 1.3, r: 0.6, far: 120, n: [1, 3], go: 1.1, run: 4, step: 7, leg: 0.4, tilt: 1, side: true, shy: 3, low: 0.5,
    lives: (h, s, b) => b[0] + b[3] > 0.7 && h > 0.7 && h < 3.2 && s < FLAT, icon: 'M12 11c4 0 6 1.800 6 4s-2.500 3.500-6 3.500S6 17 6 15s2-4 6-4zM10 11V8M14 11V8M6.500 13C3 12 3 8 5 5.500l1.500 3L9 7M17.500 13c3.500-1 3.500-5 1.500-7.500l-1.500 3L15 7M6 17l-3 2.500M18 17l3 2.500' },
  { id: 'stag', name: 'Golden stag', rarity: 'rare', how: 'Hides in the hills of the green islands. Its antlers shine', size: 1.15, r: 1.05, far: 200, n: [1, 1], go: 1.3, run: 6, step: 2.2, leg: 0.5, tilt: 0.8, shy: 9, low: 4,
    lives: (h, s, b) => b[0] + b[1] > 0.7 && h > 14 && h < 120 && s < 0.45, icon: 'M12 21c-2 0-3-3.500-3-6l1-3h4l1 3c0 2.500-1 6-3 6zM10.500 12C6 11 4.500 8 5 3M5.500 7.500 2.500 6M8 10.500 9 5M13.500 12c4.500-1 6-4 5.500-9M18.500 7.500l3-1.500M16 10.500 15 5' },
  { id: 'penguin', name: 'Penguin', rarity: 'common', how: 'Waddles in groups across the snow country', size: 1.1, r: 0.45, far: 150, n: [3, 6], go: 0.9, run: 2.6, step: 5.5, leg: 0.5, tilt: 0.15, roll: 0.17, shy: 0, low: 0.6,
    lives: (h, s, b) => b[2] > 0.6 && h > 1.6 && h < 60 && s < FLAT, icon: 'M12 3c3 0 4 2.500 4 5 2 3 2.500 11-4 11S6 11 8 8c0-2.500 1-5 4-5zM12 9c-2.500 2-3 8 0 10 3-2 2.500-8 0-10zM8.500 20.500h3M12.500 20.500h3M11 6.500l1 1.200 1-1.200' },
  { id: 'walrus', name: 'Walrus', rarity: 'uncommon', how: 'Rests on the shores of the snow country', size: 1.1, r: 1.5, far: 190, n: [1, 3], go: 0.35, run: 1.2, step: 4, leg: 0.25, tilt: 1, bob: 0.09, shy: 0, low: 0.4,
    lives: (h, s, b) => b[2] > 0.6 && h > 0.6 && h < 5 && s < 0.3, icon: 'M12 4c4 0 6 3 6 6.500S16 16 12 16s-6-2-6-5.500S8 4 12 4zM9 11.500a2 2 0 1 0 3 1.500 2 2 0 1 0 3-1.500M9.500 15.500 9 21M14.500 15.500 15 21M9.500 8v.01M14.500 8v.01' },
  { id: 'yeti', name: 'Yeti', rarity: 'rare', how: 'High on snowy heights. It walks away, and looks back', size: 1.1, r: 1.2, far: 260, n: [1, 1], go: 1.1, run: 5, step: 1.7, leg: 0.5, tilt: 0.1, roll: 0.05, shy: 45, calm: true, low: 20,
    lives: (h, s, b) => ((b[2] > 0.6 && h > 60) || (b[1] > 0.6 && h > 190)) && s < 0.6, icon: 'M12 3c3 0 4 2 4 4.500 4 1 5 5 4.500 9.500h-2.500l-1-4V21h-4v-3h-2v3H7v-8l-1 4H3.500C3 12.500 4 8.500 8 7.500 8 5 9 3 12 3zM10.500 7v.01M13.500 7v.01M10.500 9.500h3' },
  { id: 'camel', name: 'Camel', rarity: 'common', how: 'Crosses the desert, two or three together', size: 1.1, r: 1.3, far: 220, n: [1, 3], go: 1.1, run: 4, step: 1.9, leg: 0.42, tilt: 0.7, shy: 0, low: 2,
    lives: (h, s, b) => b[3] > 0.6 && h > 3 && s < 0.32, icon: 'M5 20v-8c0-1.500 1-2 2-2 .5-3 3-3 3.500 0 .5-3.500 3.500-3.500 4 0 1.500.5 2.500 0 3-2l.5-3.500h3.500M8 20v-5.500h6V20M16.500 20l-.5-6c3 0 4-3 4-6' },
  { id: 'lizard', name: 'Sand lizard', rarity: 'uncommon', how: 'Suns itself on the desert sand', size: 1.5, r: 1, far: 120, n: [1, 2], go: 1.4, run: 6, step: 6, leg: 0.5, tilt: 1, shy: 4, low: 1.5,
    lives: (h, s, b) => b[3] > 0.6 && h > 2.500 && s < 0.45, icon: 'M12 2.500c1.800 0 2.500 1.500 2 3.500 1 3 1 6-1 8.500-2 2.500-1 4.500 1.500 6-4 .5-6-3-4.500-6-1-2.500-1-5.500 0-8.500-.5-2 .2-3.500 2-3.500zM9.500 8 6 6.500M14.500 8 18 6.500M9.500 12.500 6 14.500M14 12.500l3.500 2' },
  { id: 'fennec', name: 'Fennec', rarity: 'rare', how: 'A tiny desert fox with giant ears', size: 1.45, r: 0.5, far: 150, n: [1, 1], go: 1.5, run: 7, step: 4, leg: 0.55, tilt: 0.9, shy: 7, low: 2,
    lives: (h, s, b) => b[3] > 0.6 && h > 6 && s < 0.4, icon: 'M12 20 6.500 13 3 3.500 10 10h4l7-6.500L17.500 13zM9.500 13.500v.01M14.500 13.500v.01M11 18h2' },
  // night: only out at night (src/game/daynight.js); by day its cells hold what they always held
  { id: 'hedgehog', name: 'Hedgehog', rarity: 'uncommon', how: 'Comes out at night in the green meadows', night: true, size: 1.5, r: 0.42, far: 110, n: [1, 2], go: 0.55, run: 1.8, step: 8, leg: 0.45, tilt: 0.9, shy: 3, low: 3,
    lives: (h, s, b) => b[0] > 0.6 && h > 4 && h < 90 && s < FLAT, icon: 'M3.500 17c0-4.500 3.500-8 8-8 4 0 7 2.500 8 5.500l2 1.500-2 1.500H5c-.800 0-1.500-.300-1.500-.500zM6 11 4.500 8.500M9 9.500 8.500 6.500M12.500 9l.5-3M16 10l1.500-2.500M18 14v.01M7.500 17v2M15 17v2' },
];
const N = CREATURES.length;

// ---------------------------------------------------------------- the meshes
const HEAD = 1, LEG_A = 2, LEG_B = 3, ARM = 4, TAIL = 5;   // moving parts: how each moves is in the vertex shader
const FL = 14;                                             // floats per vertex: position, normal, colour, pivot, part, glow
const BLACK = [0.015, 0.015, 0.02], EYE = [0.95, 0.95, 0.95];
export function modeller() {
  const D = []; let part = 0, piv = [0, 0, 0], glow = 0;
  const on = (p = 0, x = 0, y = 0, z = 0) => { part = p; piv = [x, y, z]; };
  const shine = (g) => { glow = g; };
  // one flat facet, its normal away from c; col: a colour, or a function of the facet's normal and middle
  const tri = (a, b, c, ctr, col) => {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = hypot(n[0], n[1], n[2]); if (l < 1e-9) return; n = n.map((q) => q / l);
    const m = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
    if (n[0] * (m[0] - ctr[0]) + n[1] * (m[1] - ctr[1]) + n[2] * (m[2] - ctr[2]) < 0) { const t = b; b = c; c = t; n = n.map((q) => -q); }
    const C = typeof col === 'function' ? col(n, m) : col;
    for (const p of [a, b, c]) D.push(p[0], p[1], p[2], n[0], n[1], n[2], C[0], C[1], C[2], piv[0], piv[1], piv[2], part, glow);
  };
  // an egg: centre, three radii, nu x nv facets, turned by rx (about x) then rz (about z)
  const egg = (x, y, z, a, b, c, col, nu = 8, nv = 6, rx = 0, rz = 0) => {
    const cx = cos(rx), sx = sin(rx), cz = cos(rz), sz = sin(rz), ctr = [x, y, z];
    const at = (i, j) => { const u = (i / nu) * TAU + PI / nu, v = (j / nv) * PI, X = a * sin(v) * sin(u), Y = b * cos(v), Z = c * sin(v) * cos(u), y1 = cx * Y - sx * Z, z1 = sx * Y + cx * Z; return [x + cz * X - sz * y1, y + sz * X + cz * y1, z + z1]; };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = at(i, j), q = at(i + 1, j), r = at(i, j + 1), s = at(i + 1, j + 1); if (j > 0) tri(p, q, r, ctr, col); if (j < nv - 1) tri(q, s, r, ctr, col); }
  };
  // a limb from p to q, radius r0 to r1 (0: a point), n sides
  const limb = (p, q, r0, r1, col, n = 5) => {
    let d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]; const l = hypot(...d); d = d.map((k) => k / l);
    const up = abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; let s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]; const m = hypot(...s); s = s.map((k) => k / m);
    const t = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]], ctr = [0, 1, 2].map((k) => (p[k] + q[k]) / 2);
    const at = (o, r, i) => { const a = (i / n) * TAU; return [0, 1, 2].map((k) => o[k] + r * (cos(a) * s[k] + sin(a) * t[k])); };
    for (let i = 0; i < n; i++) {
      const a = at(p, r0, i), b = at(p, r0, i + 1), c = r1 ? at(q, r1, i) : q, e = r1 ? at(q, r1, i + 1) : q;
      tri(a, b, c, ctr, col); if (r1) { tri(b, e, c, ctr, col); tri(c, e, q, ctr, col); } tri(a, b, p, ctr, col);
    }
  };
  const both = (f) => { f(-1); f(1); };
  // an eye on each side: a white ball and a dark pupil in front of it, looking (ox, 0, oz) outwards
  const eyes = (x, y, z, r, ox = 0.35, oz = 0.94, white = true) => both((s) => {
    if (white) egg(s * x, y, z, r, r, r, EYE, 6, 4);
    const k = white ? 0.55 : 0; egg(s * (x + ox * r * k), y, z + oz * r * k, r * (white ? 0.68 : 1), r * (white ? 0.68 : 1), r * (white ? 0.68 : 1), BLACK, 6, 4);
  });
  return { D, on, shine, tri, egg, limb, both, eyes };
}
const MODELS = {
  penguin(m) {
    const dark = [0.03, 0.04, 0.075], white = [0.88, 0.89, 0.9], org = [0.95, 0.38, 0.04];
    m.egg(0, 0.62, 0, 0.34, 0.57, 0.32, (n, p) => (abs(atan2(p[0], p[2])) < PI / 4 && p[1] < 1.02 && p[1] > 0.1 ? white : dark), 12, 8);
    m.both((s) => { m.on(s < 0 ? LEG_A : LEG_B, s * 0.15, 0.3, 0); m.egg(s * 0.16, 0.05, 0.13, 0.12, 0.05, 0.19, org, 6, 4); });
    m.on(); m.limb([0, 0.2, -0.2], [0, 0.06, -0.45], 0.12, 0, dark, 4);
    m.both((s) => { m.on(ARM, s * 0.3, 0.95, 0); m.egg(s * 0.37, 0.66, 0, 0.05, 0.34, 0.15, dark, 6, 5, 0, s * 0.12); });
    m.on(HEAD, 0, 1.05, 0); m.egg(0, 1.22, 0.02, 0.23, 0.23, 0.23, (n, p) => (abs(p[0]) > 0.1 && p[2] < 0.12 && p[2] > -0.1 && p[1] < 1.27 ? [0.98, 0.6, 0.08] : dark), 10, 7);
    m.limb([0, 1.19, 0.2], [0, 1.14, 0.47], 0.075, 0, org, 5); m.eyes(0.11, 1.29, 0.18, 0.055);
  },
  walrus(m) {
    const skin = (n) => (n[1] < -0.2 ? [0.3, 0.17, 0.12] : [0.4, 0.21, 0.13]), fin = [0.24, 0.12, 0.08], pale = [0.66, 0.45, 0.32], ivory = [0.95, 0.9, 0.76];
    m.egg(0, 0.62, -0.35, 0.78, 0.62, 1.35, skin, 10, 7); m.egg(0, 0.95, 0.6, 0.62, 0.8, 0.62, skin, 9, 7, 0.25); m.egg(0, 0.3, -1.65, 0.4, 0.28, 0.5, skin, 7, 5);
    m.both((s) => { m.on(TAIL, 0, 0.2, -1.9); m.limb([s * 0.12, 0.2, -1.85], [s * 0.26, 0.1, -2.15], 0.17, 0.1, fin, 5); m.egg(s * 0.3, 0.08, -2.3, 0.22, 0.07, 0.34, fin, 6, 4); });
    m.both((s) => { m.on(s < 0 ? LEG_A : LEG_B, s * 0.5, 0.4, 0.7); m.limb([s * 0.42, 0.55, 0.75], [s * 0.8, 0.12, 0.92], 0.26, 0.15, fin, 6); m.egg(s * 0.86, 0.08, 1.0, 0.3, 0.08, 0.34, fin, 7, 4); });
    m.on(HEAD, 0, 1.25, 0.8); m.egg(0, 1.52, 1.05, 0.42, 0.4, 0.45, skin, 9, 6);
    m.both((s) => {
      m.egg(s * 0.18, 1.37, 1.44, 0.23, 0.19, 0.2, pale, 7, 5); m.limb([s * 0.17, 1.3, 1.52], [s * 0.21, 0.62, 1.62], 0.075, 0.025, ivory, 5);
      for (let k = 0; k < 3; k++) m.limb([s * 0.28, 1.42 - k * 0.06, 1.56], [s * 0.62, 1.44 - k * 0.12, 1.68], 0.012, 0, ivory, 3);
    });
    m.egg(0, 1.5, 1.55, 0.09, 0.07, 0.07, BLACK, 6, 4); m.eyes(0.23, 1.69, 1.36, 0.065);
  },
  yeti(m) {
    const fur = (n) => (n[1] > 0.25 ? [0.82, 0.88, 0.96] : n[1] > -0.3 ? [0.62, 0.72, 0.86] : [0.42, 0.52, 0.7]), tuft = [0.7, 0.79, 0.92], tuft2 = [0.52, 0.63, 0.8], skin = [0.13, 0.27, 0.46], dark = [0.07, 0.15, 0.28];
    m.egg(0, 1.8, 0, 0.88, 1.02, 0.64, fur, 10, 8);
    m.both((s) => { m.on(s < 0 ? LEG_A : LEG_B, s * 0.4, 1.15, 0); m.limb([s * 0.4, 1.2, 0], [s * 0.42, 0.2, 0], 0.4, 0.31, fur, 7); m.egg(s * 0.43, 0.14, 0.18, 0.31, 0.15, 0.48, skin, 7, 4);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; m.limb([s * 0.42 + 0.27 * sin(a), 0.5, 0.27 * cos(a)], [s * 0.42 + 0.36 * sin(a), 0.16, 0.36 * cos(a)], 0.15, 0, tuft2, 3); } });
    // arms that hang to the knees, swinging against the legs
    m.both((s) => { m.on(s < 0 ? LEG_B : LEG_A, s * 0.8, 2.45, 0); m.egg(s * 0.8, 2.36, 0, 0.42, 0.4, 0.4, fur, 7, 5); m.limb([s * 0.88, 2.4, 0], [s * 1.12, 1.05, 0.12], 0.33, 0.25, fur, 7); m.egg(s * 1.14, 0.86, 0.16, 0.22, 0.27, 0.22, skin, 6, 5);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; m.limb([s * 1.08 + 0.22 * sin(a), 1.4, 0.1 + 0.22 * cos(a)], [s * 1.13 + 0.32 * sin(a), 0.98, 0.12 + 0.32 * cos(a)], 0.13, 0, tuft2, 3); } });
    m.on(); for (let r = 0; r < 2; r++) for (let k = 0; k < 9; k++) { const a = ((k + r / 2) / 9) * TAU, w = r ? 0.92 : 0.8, y = r ? 1.75 : 1.2; m.limb([0.82 * w * sin(a), y, 0.6 * w * cos(a)], [1.04 * w * sin(a), y - 0.5, 0.82 * w * cos(a)], 0.19, 0, r ? tuft : tuft2, 3); }
    m.on(HEAD, 0, 2.6, 0.1); m.egg(0, 3.02, 0.12, 0.52, 0.56, 0.48, fur, 9, 7); m.egg(0, 2.95, 0.42, 0.36, 0.36, 0.22, skin, 9, 6);
    for (let k = 0; k < 9; k++) { const a = -2.3 + (k / 8) * 4.6; m.limb([0.4 * sin(a), 3.0 + 0.42 * cos(a), 0.3], [0.66 * sin(a), 3.0 + 0.72 * cos(a), 0.28], 0.15, 0, k & 1 ? tuft : fur([0, 1, 0]), 3); }
    m.eyes(0.15, 3.06, 0.58, 0.09); m.limb([-0.3, 3.18, 0.56], [0.3, 3.18, 0.56], 0.07, 0.07, tuft, 4);
    m.egg(0, 2.95, 0.66, 0.08, 0.06, 0.06, dark, 6, 4); m.egg(0, 2.78, 0.58, 0.2, 0.07, 0.08, dark, 7, 4); m.both((s) => m.limb([s * 0.1, 2.75, 0.65], [s * 0.1, 2.87, 0.67], 0.035, 0, EYE, 4));
  },
  sheep(m) {
    const wool = (n) => (n[1] > -0.1 ? [0.84, 0.8, 0.7] : [0.6, 0.55, 0.47]), dark = [0.06, 0.05, 0.05];
    m.egg(0, 0.8, 0, 0.44, 0.38, 0.6, wool, 8, 6);
    for (const [x, y, z, r] of [[0.28, 0.95, 0.3, 0.25], [-0.28, 0.95, 0.28, 0.25], [0.3, 0.92, -0.18, 0.27], [-0.3, 0.92, -0.2, 0.27], [0, 1.1, 0.12, 0.27], [0, 1.08, -0.32, 0.27], [0.26, 0.68, 0.06, 0.25], [-0.26, 0.68, 0.06, 0.25], [0, 0.86, -0.56, 0.22]]) m.egg(x, y, z, r, r * 0.9, r, wool, 6, 4);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.22, 0.55, z * 0.34); m.limb([x * 0.22, 0.6, z * 0.34], [x * 0.22, 0, z * 0.34], 0.075, 0.06, dark, 5); }
    m.on(HEAD, 0, 0.98, 0.5); m.egg(0, 1.02, 0.78, 0.17, 0.2, 0.28, dark, 8, 6, 0.35); m.egg(0, 1.21, 0.64, 0.19, 0.15, 0.19, wool, 6, 5);
    m.both((s) => m.egg(s * 0.26, 1.08, 0.66, 0.15, 0.05, 0.08, dark, 6, 4, 0, s * -0.3)); m.eyes(0.13, 1.1, 0.9, 0.05, 0.7, 0.7);
  },
  hedgehog(m) {
    const quill = (n) => (n[1] > 0.3 ? [0.46, 0.36, 0.25] : [0.34, 0.26, 0.18]), tip = [0.95, 0.9, 0.8], face = [0.78, 0.63, 0.47], dark = [0.05, 0.04, 0.04];
    m.egg(0, 0.24, -0.04, 0.27, 0.21, 0.34, quill, 9, 6);
    // the quills: short cones out of the back, in rows, pale at their tips
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) {
      const a = -1.25 + (k / 6) * 2.5, z = 0.18 - r * 0.15, y0 = 0.24 + 0.17 * cos(a) * (1 - 0.15 * r), x0 = 0.25 * sin(a);
      m.limb([x0, y0, z], [x0 * 1.45, y0 + 0.1 * cos(a), z - 0.1], 0.035, 0, k & 1 ? tip : quill([0, 1, 0]), 3);
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.15, 0.12, z * 0.16); m.limb([x * 0.15, 0.12, z * 0.16], [x * 0.16, 0, z * 0.18], 0.04, 0.035, dark, 4); }
    m.on(HEAD, 0, 0.22, 0.24); m.egg(0, 0.21, 0.3, 0.14, 0.13, 0.15, face, 8, 5); m.limb([0, 0.19, 0.38], [0, 0.16, 0.56], 0.07, 0.02, face, 5);
    m.egg(0, 0.16, 0.57, 0.035, 0.03, 0.03, dark, 5, 3); m.both((s) => m.egg(s * 0.09, 0.33, 0.24, 0.045, 0.05, 0.03, face, 5, 3));
    m.shine(0.6); m.both((s) => m.egg(s * 0.075, 0.25, 0.4, 0.026, 0.026, 0.026, [0.95, 0.78, 0.35], 5, 3)); m.shine(0);   // (its eyes catch the light at night)
  },
  rabbit(m) {
    const fur = (n) => (n[1] < -0.45 ? [0.75, 0.66, 0.55] : [0.42, 0.25, 0.13]), white = [0.92, 0.9, 0.86], pink = [0.85, 0.42, 0.38];
    m.egg(0, 0.3, -0.08, 0.21, 0.25, 0.33, fur, 8, 6, 0.2); m.both((s) => m.egg(s * 0.16, 0.2, -0.2, 0.11, 0.18, 0.19, fur, 6, 5)); m.egg(0, 0.3, -0.42, 0.11, 0.11, 0.1, white, 6, 4);
    m.both((s) => { m.on(LEG_A, s * 0.15, 0.2, -0.2); m.egg(s * 0.16, 0.05, -0.06, 0.07, 0.05, 0.2, fur, 6, 4); m.on(LEG_B, s * 0.09, 0.3, 0.14); m.limb([s * 0.09, 0.26, 0.14], [s * 0.09, 0, 0.2], 0.06, 0.05, fur, 5); });
    m.on(HEAD, 0, 0.44, 0.14); m.egg(0, 0.56, 0.25, 0.16, 0.16, 0.2, fur, 8, 6); m.both((s) => m.egg(s * 0.05, 0.5, 0.41, 0.06, 0.05, 0.05, white, 5, 4)); m.egg(0, 0.55, 0.45, 0.03, 0.025, 0.025, pink, 5, 3);
    m.both((s) => { m.egg(s * 0.09, 0.9, 0.16, 0.06, 0.27, 0.035, (n) => (n[2] > 0.5 ? pink : [0.42, 0.25, 0.13]), 7, 5, -0.12, s * -0.14); }); m.eyes(0.125, 0.61, 0.33, 0.038, 0.8, 0.5, false);
  },
  camel(m) {
    const c = [0.42, 0.22, 0.09], d = [0.24, 0.11, 0.05], coat = (n) => (n[1] < -0.3 ? [0.32, 0.16, 0.07] : c);
    m.egg(0, 1.62, 0, 0.44, 0.46, 0.98, coat, 9, 7); m.egg(0, 2.08, 0.4, 0.25, 0.42, 0.29, (n) => (n[1] > 0.4 ? d : c), 7, 6); m.egg(0, 2.08, -0.38, 0.25, 0.42, 0.29, (n) => (n[1] > 0.4 ? d : c), 7, 6);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.25, 1.4, z * 0.62); m.limb([x * 0.25, 1.55, z * 0.62], [x * 0.25, 0.75, z * 0.64], 0.19, 0.1, c, 6); m.limb([x * 0.25, 0.78, z * 0.64], [x * 0.25, 0.04, z * 0.62], 0.1, 0.075, c, 6); m.egg(x * 0.25, 0.06, z * 0.62 + 0.05, 0.13, 0.06, 0.16, d, 6, 4); }
    m.on(TAIL, 0, 1.7, -0.92); m.limb([0, 1.72, -0.92], [0, 1.1, -1.08], 0.05, 0.03, c, 4); m.egg(0, 1.05, -1.09, 0.06, 0.13, 0.06, d, 5, 4);
    m.on(HEAD, 0, 1.6, 0.8); m.limb([0, 1.62, 0.7], [0, 1.5, 1.2], 0.3, 0.2, c, 7); m.egg(0, 1.52, 1.22, 0.2, 0.2, 0.2, d, 7, 5); m.limb([0, 1.5, 1.24], [0, 2.4, 1.5], 0.19, 0.13, c, 7);
    m.egg(0, 2.48, 1.6, 0.17, 0.18, 0.24, c, 8, 6); m.egg(0, 2.42, 1.86, 0.13, 0.13, 0.2, [0.55, 0.34, 0.18], 7, 5); m.egg(0, 2.64, 1.5, 0.12, 0.1, 0.14, d, 6, 4);
    m.both((s) => { m.egg(s * 0.19, 2.62, 1.46, 0.09, 0.05, 0.04, c, 5, 4, 0, s * 0.5); m.egg(s * 0.05, 2.46, 2.03, 0.025, 0.02, 0.02, BLACK, 4, 3); }); m.eyes(0.14, 2.55, 1.72, 0.05, 0.8, 0.6);
  },
  lizard(m) {
    const top = [0.06, 0.4, 0.27], belly = [0.8, 0.74, 0.4], org = [0.95, 0.36, 0.05], skin = (n) => (n[1] < -0.35 ? belly : top);
    m.egg(0, 0.2, 0, 0.2, 0.14, 0.45, skin, 8, 6); m.on(TAIL, 0, 0.18, -0.35);
    m.limb([0, 0.18, -0.3], [0.04, 0.12, -0.75], 0.13, 0.08, skin, 6); m.limb([0.04, 0.12, -0.74], [0.2, 0.06, -1.15], 0.08, 0.04, skin, 6); m.limb([0.2, 0.06, -1.14], [0.46, 0.05, -1.4], 0.04, 0, skin, 5);
    m.on(); for (let k = 0; k < 6; k++) { const z = 0.32 - k * 0.13; m.limb([0, 0.3 - 0.012 * k * k * 0.3, z], [0, 0.44 - k * 0.012, z - 0.07], 0.05, 0, org, 4); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.15, 0.18, z * 0.27); m.limb([x * 0.13, 0.2, z * 0.27], [x * 0.36, 0.22, z * 0.3], 0.07, 0.05, top, 5); m.limb([x * 0.36, 0.23, z * 0.3], [x * 0.42, 0.02, z * 0.3 + 0.08], 0.05, 0.035, top, 5); m.egg(x * 0.43, 0.025, z * 0.3 + 0.13, 0.07, 0.025, 0.09, top, 5, 3); }
    m.on(HEAD, 0, 0.22, 0.38); m.limb([0, 0.21, 0.32], [0, 0.29, 0.55], 0.14, 0.12, skin, 6); m.egg(0, 0.31, 0.65, 0.16, 0.11, 0.23, skin, 8, 6); m.eyes(0.12, 0.39, 0.67, 0.055, 0.8, 0.5);
  },
  crab(m) {
    const red = (n) => (n[1] < -0.2 ? [0.9, 0.5, 0.3] : [0.85, 0.09, 0.03]), leg = [0.75, 0.13, 0.05], tip = [0.96, 0.75, 0.6];
    m.egg(0, 0.3, 0, 0.4, 0.17, 0.28, red, 9, 6);
    m.both((s) => {
      for (let k = 0; k < 3; k++) { const z = 0.12 - k * 0.16; m.on(k & 1 ? LEG_B : LEG_A, s * 0.3, 0.27, z); m.limb([s * 0.3, 0.27, z], [s * 0.58, 0.4, z * 1.5], 0.05, 0.04, leg, 4); m.limb([s * 0.58, 0.41, z * 1.5], [s * 0.74, 0, z * 1.9], 0.045, 0.01, leg, 4); }
      m.on(ARM, s * 0.3, 0.3, 0.15); m.limb([s * 0.3, 0.3, 0.14], [s * 0.54, 0.36, 0.36], 0.06, 0.07, leg, 5); m.egg(s * 0.52, 0.42, 0.5, 0.15, 0.13, 0.17, red, 7, 5);
      m.limb([s * 0.6, 0.45, 0.58], [s * 0.45, 0.5, 0.88], 0.085, 0, tip, 5); m.limb([s * 0.44, 0.42, 0.58], [s * 0.36, 0.44, 0.8], 0.06, 0, tip, 5);
      m.on(); m.limb([s * 0.12, 0.4, 0.17], [s * 0.14, 0.6, 0.21], 0.03, 0.03, leg, 4);
    });
    m.eyes(0.14, 0.65, 0.22, 0.075);
  },
  fennec(m) {
    const c = [0.82, 0.4, 0.13], white = [0.95, 0.88, 0.76], fur = (n) => (n[1] < -0.35 ? white : c), brown = [0.25, 0.1, 0.05];
    m.egg(0, 0.43, 0, 0.165, 0.18, 0.36, fur, 8, 6); m.egg(0, 0.45, 0.26, 0.14, 0.17, 0.14, white, 7, 5);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.1, 0.4, z * 0.23); m.limb([x * 0.1, 0.42, z * 0.23], [x * 0.1, 0.12, z * 0.24], 0.065, 0.04, c, 5); m.limb([x * 0.1, 0.13, z * 0.24], [x * 0.1, 0, z * 0.25], 0.042, 0.04, brown, 5); }
    m.on(TAIL, 0, 0.45, -0.32); m.egg(0, 0.5, -0.58, 0.13, 0.13, 0.32, (n, p) => (p[2] < -0.72 ? brown : c), 8, 6, 0.35);
    m.on(HEAD, 0, 0.55, 0.28); m.egg(0, 0.7, 0.4, 0.18, 0.16, 0.18, (n, p) => (p[1] < 0.66 && n[2] > 0 ? white : c), 8, 6); m.limb([0, 0.65, 0.5], [0, 0.61, 0.74], 0.09, 0.025, white, 6); m.egg(0, 0.62, 0.74, 0.035, 0.03, 0.03, BLACK, 5, 4);
    m.both((s) => { // the ears: tall leaves, pink inside
      const b0 = [s * 0.04, 0.8, 0.36], b1 = [s * 0.2, 0.74, 0.36], t = [s * 0.33, 1.28, 0.32], mid = [s * 0.29, 0.98, 0.38], e = [s * 0.08, 1.05, 0.36], back = [s * 0.17, 0.95, 0.27], F = [s * 0.17, 0.95, -2], B = [s * 0.17, 0.95, 2], pink = [0.95, 0.55, 0.45];
      for (const [p, q] of [[b0, b1], [b1, mid], [mid, t], [t, e], [e, b0]]) { m.tri(p, q, back, B, c); m.tri(p, q, [s * 0.17, 0.95, 0.335], F, pink); }
    });
    m.eyes(0.1, 0.73, 0.54, 0.04, 0.5, 0.85, false);
  },
  stag(m) {
    const c = [0.33, 0.13, 0.05], cream = [0.85, 0.72, 0.52], dark = [0.1, 0.05, 0.03], coat = (n) => (n[1] < -0.5 ? cream : c), gold = [1, 0.42, 0.03];
    m.egg(0, 1.32, 0, 0.33, 0.36, 0.76, coat, 9, 7); m.egg(0, 1.4, 0.5, 0.29, 0.38, 0.32, c, 7, 6); m.egg(0, 1.42, -0.68, 0.2, 0.22, 0.14, cream, 7, 5);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.18, 1.2, z * 0.5); m.limb([x * 0.18, 1.3, z * 0.5], [x * 0.18, 0.65, z * 0.52], 0.15, 0.07, c, 6); m.limb([x * 0.18, 0.67, z * 0.52], [x * 0.18, 0.12, z * 0.5], 0.065, 0.05, c, 5); m.limb([x * 0.18, 0.13, z * 0.5], [x * 0.18, 0, z * 0.52], 0.06, 0.07, dark, 5); }
    m.on(TAIL, 0, 1.5, -0.74); m.egg(0, 1.42, -0.84, 0.07, 0.15, 0.06, cream, 5, 4);
    m.on(HEAD, 0, 1.5, 0.6); m.limb([0, 1.42, 0.55], [0, 2.02, 0.95], 0.25, 0.14, c, 7); m.egg(0, 1.62, 0.84, 0.16, 0.24, 0.13, cream, 6, 5, 0.5); m.egg(0, 2.12, 1.03, 0.16, 0.17, 0.22, c, 8, 6); m.limb([0, 2.08, 1.12], [0, 2.0, 1.42], 0.12, 0.075, c, 6); m.egg(0, 2.02, 1.44, 0.06, 0.05, 0.05, BLACK, 6, 4);
    m.both((s) => m.egg(s * 0.24, 2.2, 0.92, 0.14, 0.07, 0.04, c, 6, 4, 0, s * 0.35)); m.eyes(0.13, 2.17, 1.14, 0.045, 0.8, 0.6);
    m.shine(1); m.both((s) => { const A = [s * 0.08, 2.26, 0.95], B = [s * 0.36, 2.62, 0.82], C = [s * 0.56, 3.02, 0.84], E = [s * 0.5, 3.42, 1.02];
      m.limb(A, B, 0.05, 0.045, gold, 5); m.limb(B, C, 0.045, 0.038, gold, 5); m.limb(C, E, 0.038, 0, gold, 5);
      m.limb([s * 0.2, 2.42, 0.89], [s * 0.2, 2.66, 1.18], 0.036, 0, gold, 4); m.limb(B, [s * 0.34, 2.96, 1.06], 0.036, 0, gold, 4); m.limb(B, [s * 0.68, 2.68, 0.7], 0.036, 0, gold, 4); m.limb(C, [s * 0.82, 3.2, 0.7], 0.034, 0, gold, 4); }); m.shine(0);
  },
};

// ---------------------------------------------------------------- shaders
const U = /* glsl */`uniform vec4 uA[${POOL}]; uniform vec4 uB[${POOL}]; uniform vec4 uC[${POOL}]; uniform vec4 uD[${POOL}];`;
const V_BEAST = (perSlot) => /* glsl */`
${GLSL_COMMON}
// uA: position, scale; uB: heading, step phase, step size, pitch; uC: head turn, head nod, roll, seed
in vec3 aCol; in vec3 aPiv; in vec2 aPart;
${U}
out vec3 vWp; out vec3 vN; out vec4 vC;
vec3 rx(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 ry(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
vec3 rz(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
void main() {
  int i = gl_VertexID / ${perSlot}; vec4 A = uA[i], B = uB[i], C = uC[i];
  vec3 p = position, n = normal; int k = int(aPart.x + .5);
  if (k > 0) {
    vec3 q = p - aPiv; float sd = sign(aPiv.x);
    if (k == 1) { q = ry(rx(q, C.y), C.x); n = ry(rx(n, C.y), C.x); }
    else if (k == 2 || k == 3) { float a = sin(B.y + (k == 3 ? 3.14159 : 0.)) * B.z; q = rx(q, a); n = rx(n, a); }
    else if (k == 4) { float a = sd * (.12 + .06 * sin(uTime * 1.7 + C.w * 40.) + .5 * B.z * (1. + .5 * sin(B.y * 2.))); q = rz(q, a); n = rz(n, a); }
    else { float a = .3 * sin(uTime * 2.1 + C.w * 30.) + .25 * B.z * sin(B.y); q = ry(q, a); n = ry(n, a); }
    p = aPiv + q;
  }
  p.y *= 1. + .012 * sin(uTime * 2.4 + C.w * 50.);
  p = ry(rx(rz(p, C.z), B.w), B.x); n = ry(rx(rz(n, C.z), B.w), B.x);
  vec3 w = A.xyz + p * A.w;
  vWp = w; vN = n; vC = vec4(aCol * (.88 + .24 * C.w), aPart.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
}`;
const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;
const F_BEAST = /* glsl */`
${GLSL_COMMON}${OUT}
in vec3 vWp; in vec3 vN; in vec4 vC;
void main() {
  vec3 n = normalize(vN), V = normalize(uCam - vWp); float nl = sat(dot(n, uSun));
  vec3 c = vC.rgb * (sunE(1.) * nl * .62 + amb(vec3(vWp.x, 1., vWp.z), n, 1.));
  c += vC.rgb * amb(vec3(0., 1., 0.), n, 1.) * .25 * pow(1. - sat(dot(n, V)), 3.);
  c += vC.rgb * vC.a * (1.4 + .5 * sin(uTime * 2.));
  fragColor = fin(applyMedium(c, vWp));
}`;
const V_SHADE = /* glsl */`
${GLSL_COMMON}
${U}
out vec2 vQ; out float vF; out vec3 vWp;
void main() {
  vec4 A = uA[gl_InstanceID], D = uD[gl_InstanceID]; vec2 o = position.xy * D.z - uSun.xz * D.z * .45; vQ = position.xy; vF = A.w > .02 ? 1. : 0.;
  vec3 w = vec3(A.x + o.x, D.w + D.x * o.x + D.y * o.y + .07, A.z + o.y); vWp = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
}`;
const F_SHADE = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vQ; in float vF; in vec3 vWp;
void main() { float a = ss(1., .3, length(vQ)) * .62 * vF * ss(160., 90., distance(vWp, uCam)); if (a < .004) discard; fragColor = vec4(.01, .015, .03, a); }`;

// ---------------------------------------------------------------- where they live
// the villages stand where src/world/land/index.js puts them (villageCentre is not exported there: this is the same rule)
const inVillage = (x, z) => {
  const CV = 512, M = WORLD / CV - 1, cx = floor(x / CV), cz = floor(z / CV), wx = cx & M, wz = cz & M;
  if (ihash(wx, wz, 77) > 0.62) return false;
  for (let k = 0; k < 5; k++) { const vx = (cx + 0.2 + 0.6 * ihash(wx, wz, 100 + k)) * CV, vz = (cz + 0.2 + 0.6 * ihash(wx, wz, 200 + k)) * CV, h = terrain(vx, vz); if (TO[4] > 0.9 && h > 5 && h < 110 && hypot(TO[1], TO[2]) < 0.22) return hypot(x - vx, z - vz) < 84 + 60 * ihash(wx, wz, 78); }
  return false;
};
// what lives in a cell: o.k = the kind (an index, -1: nothing), o.x, o.z = the middle of the group, o.n = how many
const ORDER = { rare: 0, uncommon: 1, common: 2 }, BY = [0, 1, 2].map((r) => CREATURES.map((c, i) => i).filter((i) => ORDER[CREATURES[i].rarity] === r)), FIT = new Int8Array(N);
export function creatureCell(cx, cz, o, night = false) {
  const wx = cx & MASK, wz = cz & MASK, roll = ihash(wx, wz, 501); o.k = -1; o.cx = cx; o.cz = cz;
  const tier = roll < RARE ? 0 : roll < RARE + UNCOMMON ? 1 : roll < RARE + UNCOMMON + COMMON ? 2 : 3; if (tier > 2) return o;
  for (let t = 0; t < 6; t++) {
    const x = (cx + 0.1 + 0.8 * ihash(wx, wz, 510 + t)) * CELL, z = (cz + 0.1 + 0.8 * ihash(wx, wz, 520 + t)) * CELL, h = terrain(x, z); if (h < 0.5 || TO[4] < 0.5) continue;
    const s = hypot(TO[1], TO[2]), b = biome(x, z); let n = 0; for (const i of BY[tier]) if (CREATURES[i].lives(h, s, b) && (night || !CREATURES[i].night)) FIT[n++] = i;
    if (!n || inVillage(x, z)) continue;
    const k = FIT[floor(ihash(wx, wz, 530) * n)], g = CREATURES[k].n; o.k = k; o.x = x; o.z = z; o.n = g[0] + floor(ihash(wx, wz, 531) * (g[1] - g[0] + 0.999)); return o;
  }
  return o;
}

// ---------------------------------------------------------------- the module
export function createCreatures({ scene, P, save, store, on = {} }) {
  // ---- meshes: one copy of each kind, then a buffer with room for POOL of them
  const src = CREATURES.map((c) => { const m = modeller(); MODELS[c.id](m); return new Float32Array(m.D); });
  const PER = max(...src.map((a) => a.length / FL)), data = new Float32Array(POOL * PER * FL), ib = new THREE.InterleavedBuffer(data, FL); ib.setUsage(THREE.DynamicDrawUsage);
  const g = new THREE.BufferGeometry(), at = (n, o) => new THREE.InterleavedBufferAttribute(ib, n, o);
  g.setAttribute('position', at(3, 0)); g.setAttribute('normal', at(3, 3)); g.setAttribute('aCol', at(3, 6)); g.setAttribute('aPiv', at(3, 9)); g.setAttribute('aPart', at(2, 12)); g.setDrawRange(0, 0);
  const four = () => new Float32Array(POOL * 4), A = four(), B = four(), C = four(), D = four();
  const uniforms = { uA: { value: A }, uB: { value: B }, uC: { value: C }, uD: { value: D } };
  const mesh = new THREE.Mesh(g, worldMaterial({ vert: V_BEAST(PER), frag: F_BEAST, uniforms })); mesh.name = 'creatures';
  const q = new THREE.PlaneGeometry(2, 2), sg = new THREE.InstancedBufferGeometry(); sg.index = q.index; sg.setAttribute('position', q.attributes.position); sg.instanceCount = 0;
  const shade = new THREE.Mesh(sg, worldMaterial({ vert: V_SHADE, frag: F_SHADE, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); shade.name = 'creatures shade';
  const group = new THREE.Group(); group.add(mesh, shade); group.visible = false; scene.add(group); mesh.frustumCulled = shade.frustumCulled = false;

  // ---- the list
  save.creatures ||= {};
  const EXTRA = [], kind = (id) => CREATURES.find((e) => e.id === id) || EXTRA.find((e) => e.id === id);
  const got = save.creatures, done = (id) => !!got[id], count = () => { let n = 0; for (const c of CREATURES) if (got[c.id]) n++; for (const c of EXTRA) if (got[c.id]) n++; return n; };
  function hit(id, quiet) {
    const c = kind(id); if (!c || done(id)) return false;
    got[id] = 1; store(save); on.change?.(); if (!quiet) on.first?.(c, count(), N + EXTRA.length); return true;
  }
  function extend(list) { for (const c of list || []) if (c && c.id && !kind(c.id)) EXTRA.push(c); on.change?.(); }
  const TICK = '<b><svg viewBox="0 0 24 24"><path d="M5.5 12.5l4.5 4.5 8.5-10"/></svg></b>';

  save.album ||= {};
  const ALBUM = 'duckventure-album'; let thumbs = {};
  try { thumbs = JSON.parse(localStorage.getItem(ALBUM) || '{}') || {}; } catch { thumbs = {}; }
  const pic = (id) => (save.album[id] && thumbs[id]) || '';
  function photo(id, url) {
    const c = kind(id); if (!c) return false;
    const first = !save.album[id]; save.album[id] = 1; hit(id, true); if (url) thumbs[id] = url;
    try { localStorage.setItem(ALBUM, JSON.stringify(thumbs)); } catch { /* full: the flag is kept, the picture is not */ }
    store(save); on.change?.(); return first;
  }
  // the creatures standing well in a picture: in front, inside the frame, at least 6 % of its height tall, and not
  // behind the ground (five points along the line of sight)
  const TALL = { rabbit: 1, sheep: 1.2, crab: 0.6, stag: 3, penguin: 1.4, walrus: 1.6, yeti: 3.4, camel: 2.6, lizard: 0.4, fennec: 1.2, hedgehog: 0.5 };
  const pa = new THREE.Vector3(), pb = new THREE.Vector3();
  function inView(camera, W, H) {
    const out = [], cp = camera.position;
    for (const o of pool) {
      if (!o.on || !group.visible) continue;
      const tall = (TALL[o.c.id] || 1) * o.c.size, dx = deltaW(o.x - cp.x), dz = deltaW(o.z - cp.z), x = cp.x + dx, z = cp.z + dz;
      if (hypot(dx, dz) > 140) continue;
      pa.set(x, o.y, z).project(camera); pb.set(x, o.y + tall, z).project(camera);
      if (pa.z > 1 || pb.z > 1 || pa.z < -1) continue;
      const px = (pa.x * 0.5 + 0.5) * W, py0 = (0.5 - pa.y * 0.5) * H, py1 = (0.5 - pb.y * 0.5) * H, ph = py0 - py1;
      if (ph < H * 0.06 || px < W * 0.03 || px > W * 0.97 || py1 < 0 || py0 > H * 1.02) continue;
      let hid = false; const my = o.y + tall * 0.6;
      for (let k = 1; k <= 5 && !hid; k++) { const f = k / 6, sx = cp.x + dx * f, sz = cp.z + dz * f, sy = cp.y + (my - cp.y) * f; if (terrain(sx, sz) > sy + 0.2) hid = true; }
      if (!hid) out.push({ c: o.c, px, py: (py0 + py1) / 2, ph });
    }
    return out;
  }
  const row = (c) => { const p = pic(c.id), seen = done(c.id);
    const icon = p ? `<i class="ph${c.rarity === 'rare' ? ' gold' : ''}" style="background-image:url(${p})">${TICK}</i>` : `<i><svg viewBox="0 0 24 24"><path d="${c.icon}"/></svg>${seen ? TICK : ''}</i>`;
    const how = p ? 'In your album · ' + c.how : seen ? c.how + ' · Its photo: the camera button while it is in sight' : c.how;
    return `<div class="trick${seen ? ' on' : ''}">${icon}<span><strong>${c.name} <em class="${c.rarity}">${c.rarity}</em></strong><small>${how}</small></span></div>`; };
  const html = () => CREATURES.map(row).join('') + (EXTRA.length ? '<h3 class="more">On the other worlds</h3>' + EXTRA.map(row).join('') : '');

  // ---- the cells around the duck, and the pool
  const cells = Array.from({ length: GRID * GRID }, () => ({ k: -1, x: 0, z: 0, n: 0, cx: 1e9, cz: 1e9, live: 0 }));
  const pool = Array.from({ length: POOL }, (_, slot) => ({ slot, on: false, c: null, cell: null, cx: 0, cz: 0, hx: 0, hz: 0, x: 0, z: 0, y: 0, gx: 0, gz: 0, yaw: 0, sp: 0, tx: 0, tz: 0, wait: 0, ph: 0, amp: 0, look: 0, nod: 0, glance: 0, glT: 0, seed: 0, back: 0, far: 0 }));
  let live = 0, seenT = 0; const v = new THREE.Vector3();
  const ok = (c, h) => h > c.low && hypot(TO[1], TO[2]) < 0.8;
  const stand = (o) => { o.y = terrain(o.x, o.z); o.gx = TO[1]; o.gz = TO[2]; };
  function settle(cell) {
    const c = CREATURES[cell.k], wx = cell.cx & MASK, wz = cell.cz & MASK;
    let free = 0; for (const o of pool) if (!o.on) free++; if (free < cell.n) return;
    for (let m = 0; m < cell.n; m++) {
      const a = TAU * ihash(wx, wz, 540) + 2.4 * m, d = c.r * Math.sqrt(m) * (2.4 + 0.7 * ihash(wx, wz, 550 + m)), x = cell.x + cos(a) * d, z = cell.z + sin(a) * d;
      const h = terrain(x, z); if (m && !ok(c, h)) continue;
      const o = pool.find((e) => !e.on);
      o.on = true; o.c = c; o.cell = cell; o.cx = cell.cx; o.cz = cell.cz; o.hx = o.x = o.tx = x; o.hz = o.z = o.tz = z; o.y = h; o.gx = TO[1]; o.gz = TO[2];
      o.seed = ihash(wx, wz, 560 + m); o.yaw = TAU * ihash(wx, wz, 570 + m); o.sp = o.amp = o.look = o.nod = 0; o.wait = 1 + 5 * o.seed; o.glT = o.back = 0; o.ph = 6 * o.seed;
      data.set(src[cell.k], o.slot * PER * FL); data.fill(0, o.slot * PER * FL + src[cell.k].length, (o.slot + 1) * PER * FL); ib.addUpdateRange(o.slot * PER * FL, PER * FL); ib.needsUpdate = true;
      cell.live++; live++;
    }
  }
  const drop = (o) => { o.on = false; A[o.slot * 4 + 3] = 0; live--; o.cell.live--; };
  function clear() { if (live) for (const o of pool) if (o.on) drop(o); group.visible = false; }

  function look() {     // cells that came near, a few a frame; groups that came into sight
    const c0 = floor(P.pos.x / CELL), c1 = floor(P.pos.z / CELL); let left = 3;
    for (let j = -WIN; j <= WIN; j++) for (let i = -WIN; i <= WIN; i++) {
      const cx = c0 + i, cz = c1 + j, e = cells[(cx & (GRID - 1)) + GRID * (cz & (GRID - 1))];
      if (e.cx !== cx || e.cz !== cz) { if (!left) continue; left--; if (e.live) for (const o of pool) if (o.on && o.cell === e) drop(o); creatureCell(cx, cz, e, night); }
      if (e.k >= 0 && !e.live && hypot(e.x - P.pos.x, e.z - P.pos.z) < CREATURES[e.k].far) settle(e);
    }
  }

  function move(o, dt) {
    const c = o.c, big = P.size > 1.5, dx = o.x - P.pos.x, dz = o.z - P.pos.z, d = hypot(dx, dz), near = abs(P.pos.y - o.y) < 12 + P.size;
    const room = big ? 0.9 * P.size + 6 : c.shy, flee = near && d < room && (big || c.calm || P.speed > 1.2 || d < c.shy * 0.5);
    const hd = hypot(o.x - o.hx, o.z - o.hz), limit = c.calm ? 70 : big ? 60 : 26;
    let want = 0, dir = o.yaw - (c.side ? PI / 2 : 0);
    if (flee && hd < limit) { want = c.calm && !big ? c.go : c.run; dir = atan2(dx, -dz); o.tx = o.x; o.tz = o.z; o.wait = 1.5 + 2 * o.seed; }
    else if (o.wait > 0) o.wait -= dt;
    else {
      const ex = o.tx - o.x, ez = o.tz - o.z, e = hypot(ex, ez);
      if (e < 0.4) { const a = Math.random() * TAU, r = (c.calm ? 16 : 5 + 4 * c.r) * Math.sqrt(Math.random()); o.tx = o.hx + cos(a) * r; o.tz = o.hz + sin(a) * r; o.wait = 1.5 + 6 * Math.random(); }
      else { want = c.go * (hd > limit * 0.6 ? 1.6 : 1); dir = atan2(ex, -ez); }
    }
    o.sp = damp(o.sp, want, want > o.sp ? 4 : 6, dt);
    if (want) { let t = dir + (c.side ? PI / 2 : 0) - o.yaw; t = atan2(sin(t), cos(t)); o.yaw += t * (1 - Math.exp(-dt * (want > 3 ? 7 : 3))); }
    // a step, and room for the others and for the duck
    const h = o.yaw - (c.side ? PI / 2 : 0); let x = o.x + sin(h) * o.sp * dt, z = o.z - cos(h) * o.sp * dt, moved = o.sp > 0.02;
    if (moved) for (const p of pool) if (p !== o && p.on) { const ex = x - p.x, ez = z - p.z, e = hypot(ex, ez), R = (c.r + p.c.r) * 0.95; if (e < R && e > 1e-3) { const f = min(R - e, 1.5 * dt) / e; x += ex * f; z += ez * f; } }
    if (near && !big) { const R = c.r + 0.55; if (d < R && d > 1e-3 && P.pos.y - o.y < 2.5 * c.size) { const f = min(R - d, 6 * dt) / d; x += dx * f; z += dz * f; moved = true; } }
    if (moved) {
      const y = terrain(x, z);
      if (ok(c, y)) { o.x = x; o.z = z; o.y = y; o.gx = TO[1]; o.gz = TO[2]; } else { o.sp = 0; o.tx = o.hx; o.tz = o.hz; o.wait = 0.8; }
    }
    o.amp = damp(o.amp, sstep(0.05, 0.7 * c.go, o.sp), 8, dt); o.ph += dt * c.step / c.size * o.sp;
    // the head: towards the duck when it is close, else a glance here and there; the yeti looks over its shoulder
    let t = o.glance, nod = 0;
    if (near && d < 20 + (c.calm ? 30 : 0)) {
      let a = atan2(-dx, dz) - o.yaw; a = atan2(sin(a), cos(a)); const top = c.calm ? 1.5 : 1.1;
      if (c.calm && o.sp > 0.3) { o.back = (o.back + dt) % 6; t = o.back > 2.5 ? clamp(a, -top, top) : 0; } else t = abs(a) < 2.4 ? clamp(a, -top, top) : 0;
      nod = clamp((o.y + c.size - P.pos.y) / max(d, 3), -0.5, 0.3);
    } else if ((o.glT -= dt) < 0) { o.glT = 1 + 3 * Math.random(); o.glance = (Math.random() - 0.5) * 1.6; }
    o.look = damp(o.look, t, 4, dt); o.nod = damp(o.nod, nod, 4, dt);
  }

  function pose(o) {
    const c = o.c, i = o.slot * 4, s = sin(o.yaw), k = cos(o.yaw), d = hypot(o.x - P.pos.x, o.z - P.pos.z);
    const size = c.size * (0.9 + 0.2 * o.seed) * sstep(c.far, c.far * 0.88, d), tilt = c.tilt, step = sin(o.ph);
    const up = (c.hop || 0) * abs(step) * o.amp + (c.bob || 0) * abs(step) * o.amp;
    A[i] = o.x; A[i + 1] = o.y + up - 0.02; A[i + 2] = o.z; A[i + 3] = size;
    B[i] = PI - o.yaw; B[i + 1] = o.ph; B[i + 2] = c.leg * o.amp; B[i + 3] = -Math.atan(clamp(o.gx * s - o.gz * k, -0.8, 0.8)) * tilt - (c.hop ? 0.3 * cos(o.ph) * sin(o.ph) * o.amp : 0);
    C[i] = -o.look; C[i + 1] = o.nod; C[i + 2] = -Math.atan(clamp(o.gx * k + o.gz * s, -0.8, 0.8)) * tilt + (c.roll || 0) * cos(o.ph) * o.amp; C[i + 3] = o.seed;
    D[i] = o.gx; D[i + 1] = o.gz; D[i + 2] = 1.75 * c.r * size / c.size; D[i + 3] = o.y;
  }

  // is one of them clearly seen for the first time? near, in the picture, and no hill between
  function watch(camera) {
    const reach = P.size > 1.5 ? 220 : SEEN;
    for (const o of pool) {
      if (!o.on || got[o.c.id]) continue;
      const hy = o.y + 0.7 * o.c.size; if (hypot(o.x - P.pos.x, o.z - P.pos.z, o.y - P.pos.y) > reach) continue;
      v.set(o.x, hy, o.z).applyMatrix4(camera.matrixWorldInverse); if (v.z > -0.5) continue; v.applyMatrix4(camera.projectionMatrix); if (abs(v.x) > 0.85 || abs(v.y) > 0.85) continue;
      const q = camera.position; let clear = true;
      for (let t = 0.2; t < 0.95 && clear; t += 0.15) if (terrain(q.x + (o.x - q.x) * t, q.z + (o.z - q.z) * t) > q.y + (hy - q.y) * t) clear = false;
      if (clear) { hit(o.c.id); return; }
    }
  }

  // quiet: nothing is noted as seen (behind the menu); isNight: the night's creatures are out. When night falls or
  // ends, the cells with nobody standing in them are looked at again (those in sight keep theirs until left behind)
  let night = false;
  function update(dt, camera, { away = false, quiet = false, isNight = false } = {}) {
    if (isNight !== night) { night = isNight; for (const e of cells) if (!e.live) e.cx = 1e9; }
    if (away || P.pos.y < -2 || P.pos.y > TOP || P.speed > 260) { if (live || group.visible) clear(); return; }
    look();
    if (!live) { group.visible = false; return; }
    let top = 0;
    for (const o of pool) {
      if (!o.on) continue;
      if (hypot(o.x - P.pos.x, o.z - P.pos.z) > o.c.far + 40) { drop(o); continue; }
      move(o, dt); pose(o); top = o.slot + 1;
    }
    group.visible = top > 0; g.setDrawRange(0, top * PER); sg.instanceCount = top;
    if (!quiet && (seenT -= dt) < 0) { seenT = 0.3; watch(camera); }
  }

  // the nearest cell of a kind (for the tests): { x, z, n, dist }, or null within `rings` cells
  function nearest(id, x = P.pos.x, z = P.pos.z, rings = 260) {
    const k = CREATURES.findIndex((c) => c.id === id), c0 = floor(x / CELL), c1 = floor(z / CELL), e = {}; let best = null;
    for (let r = 0; r <= rings && !(best && best.dist < (r - 1) * CELL); r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i += abs(j) === r ? 1 : max(2 * r, 1)) {
      creatureCell(c0 + i, c1 + j, e, !!CREATURES[k].night); if (e.k !== k) continue;
      const d = hypot(deltaW(e.x - x), deltaW(e.z - z)); if (!best || d < best.dist) best = { x: e.x, z: e.z, n: e.n, dist: d };
    }
    return best;
  }
  return { list: CREATURES, extra: EXTRA, extend, done, hit, html, photo, pic, inView, get photos() { return CREATURES.concat(EXTRA).reduce((n, c) => n + (save.album[c.id] ? 1 : 0), 0); }, update, nearest, group, mesh, pool, tris: src.map((a) => a.length / FL / 3), uniforms, get live() { return live; }, get count() { return count(); }, get total() { return N + EXTRA.length; } };
}
