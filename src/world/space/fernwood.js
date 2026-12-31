// ============================================================================
// Fernwood, the prehistoric world: ferns taller than the duck, tree ferns, tall old trees, mossy rocks, nests of eggs, a
// hazy sky and a volcano that smokes. (fern_world.js: where it is; fern_fauna.js: its creatures; longneck.js: the one to ride.)
//
// The world is far too big for a list of its plants: each kind has a grid laid over it (on the faces of a cube round the
// world), and a cell's own number says whether a plant stands in it, where, how big. Only the cells near the duck are
// looked at, again after every few metres, one or two kinds a frame. One instanced mesh a kind, with the vehicles' material
// (its program is already built). The sky is one box round the camera, with the one shader program this world adds.
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';
import { radiusAt, lakeRadius, hashu } from './surface.js';
import { createFauna } from './fauna.js';
import { createPlume } from './plume.js';
import { createLongneck } from './longneck.js';
import { FERN_CAST, FERN_MODELS, HERDS, LONGNECK } from './fern_fauna.js';
import { kit, kitMaterial } from './fern_kit.js';
import { createFernScene } from './fern_scene.js';
import { FERN_CAST2, FERN_MODELS2, HERDS2 } from './fern_fauna2.js';
import { giantTree, clump, CLUMP, bones, pond } from './fern_models.js';
import { clear, waterAt, tarAt } from './fern_places.js';

const V3 = THREE.Vector3, TAU = Math.PI * 2;
const ROOT = [0.05, 0.16, 0.03], TIP = [0.24, 0.52, 0.09], ROOT2 = [0.04, 0.20, 0.09], TIP2 = [0.16, 0.50, 0.20], NEW = [0.46, 0.66, 0.14];
const BARK = [0.21, 0.12, 0.065], BARK2 = [0.30, 0.17, 0.09], PINE = [0.045, 0.17, 0.06], PINE2 = [0.09, 0.27, 0.08], STONE = [0.31, 0.30, 0.26], MOSS = [0.17, 0.36, 0.07], EGG = [0.92, 0.86, 0.72], STRAW = [0.42, 0.29, 0.12];

// ---------------------------------------------------------------- the plants (metres, standing on y = 0)
function fern() {   // about 2 m: tall fronds in the middle, low ones round them
  const B = kit();
  for (let k = 0; k < 6; k++) B.frond({ yaw: k * 1.05, len: 1.45 + 0.2 * (k % 2), rise: 5 - 0.5 * (k % 3), droop: 3.1, wide: 0.42, n: 6, col: ROOT, col2: TIP });
  for (let k = 0; k < 5; k++) B.frond({ yaw: k * 1.257 + 0.5, len: 1.9, rise: 2.7, droop: 2.1, wide: 0.42, n: 5, col: ROOT, col2: TIP });
  return B.done();
}
function fiddle() {   // broader and bluer, with two young fronds still rolled up
  const B = kit();
  for (let k = 0; k < 7; k++) B.frond({ yaw: k * 0.898, len: 1.7, rise: 4.1 + 0.4 * (k % 2), droop: 2.8, wide: 0.55, n: 5, col: ROOT2, col2: TIP2 });
  for (const s of [-1, 1]) {
    B.limb([s * 0.08, 0, 0], [s * 0.2, 1.25, 0.1], 0.05, 0.035, NEW, 1, 5);
    let p = [s * 0.2, 1.25, 0.1]; for (let k = 1; k < 6; k++) { const a = k * 1.1, r = 0.2 - 0.026 * k, o = [s * (0.2 + 0.2 - r * Math.cos(a)), 1.25 + r * Math.sin(a), 0.1]; B.limb(p, o, 0.036, 0.034, NEW, 1, 3); p = o; }
  }
  return B.done();
}
function treeFern() {
  const B = kit(), t = [[0, 0, 0], [0.18, 2.2, 0.05], [0.1, 4.3, 0.2], [0.2, 5.6, 0.25]], r = [0.34, 0.25, 0.22, 0.26];
  for (let i = 0; i < 3; i++) B.limb(t[i], t[i + 1], r[i], r[i + 1], i & 1 ? BARK2 : BARK, 7, 7);
  for (let k = 0; k < 9; k++) B.frond({ at: t[3], yaw: k * 0.698, len: 3.1, rise: 2.6, droop: 3.4, wide: 0.75, n: 6, col: ROOT, col2: TIP });
  for (let k = 0; k < 5; k++) B.frond({ at: t[3], yaw: k * 1.257 + 0.3, len: 1.9, rise: 4.2, droop: 2.9, wide: 0.6, n: 4, col: ROOT, col2: NEW });
  return B.done();
}
function oldTree() {   // a tall bare trunk, its branches in flat rounds near the top
  const B = kit();
  B.limb([0, 0, 0], [0.2, 12, 0], 0.75, 0.48, BARK2, 7, 7); B.limb([0.2, 12, 0], [0, 23, 0.1], 0.48, 0.14, BARK, 7, 5);
  [[11.5, 3.9], [14.6, 4.5], [17.6, 3.9], [20.4, 2.9], [22.9, 1.7]].forEach(([y, a], i) => B.egg(0.1, y, 0, a, 0.75, a, (n) => (n.y > 0.1 ? PINE2 : PINE), 1, 7, 3, i & 1 ? 0.1 : -0.08));
  return B.done();
}
function horsetail() {
  const B = kit();
  for (const [x, z, h] of [[0, 0, 3.4], [0.5, 0.25, 2.5], [-0.3, 0.5, 2.0]]) for (let k = 0; k < 5; k++) {
    const y = h * k / 5, w = 0.4 * (1 - k / 6);
    B.limb([x, y, z], [x, y + h / 5, z], 0.075 - 0.01 * k, 0.06 - 0.01 * k, k & 1 ? TIP : NEW, 1, 5);
    if (k) for (let j = 0; j < 6; j++) { const a = j * 1.047 + k, p = new V3(x, y, z), o = new V3(x + Math.sin(a) * w, y + 0.32, z + Math.cos(a) * w), s = new V3(Math.cos(a) * 0.05, 0, -Math.sin(a) * 0.05); B.leaf(p.clone().add(s), p.sub(s), o, new V3(Math.sin(a) * 0.4, 0.9, Math.cos(a) * 0.4).normalize(), TIP); }
  }
  return B.done();
}
function cycad() {
  const B = kit(); B.egg(0, 0.55, 0, 0.42, 0.75, 0.42, BARK2, 7, 8, 6);
  for (let k = 0; k < 11; k++) B.frond({ at: [0, 1.15, 0], yaw: k * 0.571, len: 1.55, rise: 1.7 + 0.5 * (k % 2), droop: 1.7, wide: 0.24, n: 5, col: ROOT2, col2: TIP });
  B.egg(0, 1.5, 0, 0.17, 0.38, 0.17, [0.82, 0.36, 0.07], 1, 7, 5);
  return B.done();
}
function rock() {   // moss on top
  const B = kit(), g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.86 + 0.13 * Math.sin(v.x * 3.1 + 1) * Math.sin(v.z * 2.7) + 0.09 * Math.sin(v.y * 4.3 + v.x * 2); p.setXYZ(i, v.x * k * 1.12, v.y * k * 0.8 + 0.22, v.z * k * 0.95); }
  g.computeVertexNormals();
  return B.add(g, (n, q) => (n.y + 0.25 * Math.sin(q.x * 5) * Math.sin(q.z * 4.3) > 0.35 ? MOSS : STONE), 7).done();
}
function nest() {
  const B = kit();
  for (let k = 0; k < 14; k++) { const a = k * TAU / 14, b = a + 0.62; B.limb([Math.sin(a) * 0.8, 0.1 + 0.1 * (k % 2), Math.cos(a) * 0.8], [Math.sin(b) * 0.86, 0.22 - 0.1 * (k % 2), Math.cos(b) * 0.86], 0.13, 0.1, k % 3 ? STRAW : BARK2, 7, 5); }
  B.egg(0, 0.02, 0, 0.75, 0.1, 0.75, STRAW, 7, 9, 4);
  const spots = (n, p) => (Math.sin(p.x * 17) * Math.sin(p.y * 15 + 1) * Math.sin(p.z * 16) > 0.35 ? [0.45, 0.62, 0.6] : EGG);
  B.egg(0.26, 0.33, 0.1, 0.21, 0.29, 0.21, spots, 0, 10, 8, 0.3); B.egg(-0.22, 0.32, 0.2, 0.2, 0.28, 0.2, spots, 0, 10, 8, -0.35); B.egg(-0.02, 0.34, -0.26, 0.21, 0.3, 0.21, spots, 0, 10, 8, 0.15);
  return B.done();
}
// cell: the grid's step (m); fill: the part of its cells that hold one; near: drawn to here (m); solid, high: a sphere the
// duck walks round (radius, its height, for a plant of size 1); keep(d, s): not here (metres from the clearing, towards the
// volcano and to the right of it)
const HOME = [25, 9.5];   // where the long-neck stands (d, s)
const round = (d, s, a, b, q) => (d - a) * (d - a) + (s - b) * (s - b) < q * q;
const path = (d, s, w) => d > -4 && d < 70 && Math.abs(s) < w;
const glade = (d, s, more) => HERDS.some((h) => h[4] && round(d, s, h[2], h[3], h[4] + more));   // where the creatures near the clearing graze
const low = (d, s) => glade(d, s, 0) || round(d, s, 0, 0, 7) || path(d, s, 2.2) || round(d, s, HOME[0], HOME[1] - 1, 8.5);
const view = (d, s) => round(d, s, 0, 0, 24) || (d > 0 && d < 900 && Math.abs(s) < 15 + 0.34 * d) || glade(d, s, 3);   // (open towards the volcano: its whole cone shows between the trees)
const stone = (d, s) => glade(d, s, 2) || round(d, s, 0, 0, 12) || path(d, s, 5) || round(d, s, HOME[0], HOME[1], 12);
const KINDS = [
  { id: 'fern', geo: fern, cell: 4.4, fill: 0.72, near: 66, s: [0.8, 1.3], keep: low, clump: 1, size: 0 },
  { id: 'fiddle', geo: fiddle, cell: 7, fill: 0.7, near: 74, s: [0.75, 1.25], keep: low, clump: 1, size: 0 },
  { id: 'treefern', geo: treeFern, cell: 17, fill: 0.6, near: 170, s: [0.7, 1.35], keep: (d, s) => round(d, s, 0, 0, 16) || path(d, s, 8) || (d > 0 && d < 400 && Math.abs(s) < 4 + 0.24 * d) || glade(d, s, 3) || round(d, s, HOME[0], HOME[1], 13), solid: 0.45, high: 0.6 },
  { id: 'oldtree', geo: oldTree, cell: 33, fill: 0.75, near: 390, s: [0.7, 1.3], keep: view, solid: 0.95, high: 0.6 },
  { id: 'horsetail', geo: horsetail, cell: 12, fill: 0.5, near: 70, s: [0.7, 1.2], keep: low, clump: 1, size: 0 },
  { id: 'cycad', geo: cycad, cell: 15, fill: 0.6, near: 85, s: [0.8, 1.4], size: 1, keep: stone, solid: 0.5, high: 0.5 },
  { id: 'rock', geo: rock, cell: 17, fill: 0.6, near: 125, s: [0.45, 2.1], size: 1, keep: stone, solid: 0.95, high: 0.2 },
  { id: 'nest', geo: nest, cell: 52, fill: 0.7, near: 65, s: [0.9, 1.3], size: 1, keep: (d, s) => round(d, s, 0, 0, 15) || path(d, s, 4) || glade(d, s, 2) || round(d, s, HOME[0], HOME[1], 12) },
  // all over the world: giant trees that stand over everything, rings of bouncy mushrooms, old bones, ponds
  { id: 'giant', geo: giantTree, cell: 135, fill: 0.62, near: 640, s: [0.62, 1.05], keep: (d, s) => view(d, s) || round(d, s, 0, 0, 70), solid: 3.9, high: 1.5 },
  { id: 'clump', geo: clump, cell: 74, fill: 0.5, near: 150, s: [0.8, 1.5], size: 1, keep: (d, s) => stone(d, s) || round(d, s, 0, 0, 40), bouncy: 1 },
  { id: 'bones', geo: bones, cell: 270, fill: 0.55, near: 210, s: [0.55, 0.95], keep: (d, s) => view(d, s) || round(d, s, 0, 0, 180) },
  { id: 'pond', geo: pond, cell: 96, fill: 0.5, near: 160, s: [0.8, 1.7], size: 2, flat: 9, keep: (d, s) => view(d, s) || round(d, s, 0, 0, 50) },
];

// ---------------------------------------------------------------- the sky: pale at the horizon, soft clouds, the sun's haze; gone at night and from high up
const SKY_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
out vec3 vR;
void main() { vR = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (position * 1000.), 1.); gl_Position.z = gl_Position.w * .99999; }`;
const SKY_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec3 vR;
uniform float uAmount;
void main() {
  vec3 rd = normalize(vR), up = normalize(-uNear.xyz), u = qrot(vec4(-uFQ.xyz, uFQ.w), rd);
  float y = dot(rd, up), sy = dot(up, uSun), s = sat(dot(rd, uSun)), day = ss(-.16, .2, sy), low = ss(.45, .05, sy);
  vec3 c = mix(mix(vec3(1.75, 1.72, 1.22), vec3(2.3, 1.15, .5), low), mix(vec3(.34, .86, 1.12), vec3(.32, .5, .85), low), pow(sat(y * 1.05 + .02), .6));
  c += vec3(1.5, 1.05, .5) * (.55 * pow(s, 5.) + .8 * pow(s, 40.)) + SUNC * 9. * ss(.9994, .9998, s);
  vec3 w = abs(u); w /= w.x + w.y + w.z;
  vec3 q = u * vec3(.62, .62, .62) + uTime * .0006;
  float n = texture(uMap, q.yz).b * w.x + texture(uMap, q.zx + .3).b * w.y + texture(uMap, q.xy + .6).b * w.z;
  float m = texture(uMap, q.yz * 3.1).a * w.x + texture(uMap, q.zx * 3.1).a * w.y + texture(uMap, q.xy * 3.1).a * w.z;
  c = mix(c, mix(vec3(2.35, 2.25, 1.95), vec3(2.5, 1.3, .8), low), .75 * ss(.42, .72, n + .3 * (m - .5)) * ss(.0, .3, y));
  float a = uAmount * day;
  fragColor = vec4(c * (a * (.35 + .65 * day)), a);
}`;

// ---------------------------------------------------------------- the biggest ones, for the journal and the album
const big = (id, name, rarity, how, icon) => ({ id, name, rarity, how, world: 'fernwood', icon });
const FERN_BIG = [
  big('trex', 'T-rex', 'uncommon', 'Walks its round near the clearing of Fernwood. Come close and it runs after you, all roar and no harm', 'M20.500 4.500c-3-1.500-6.500-1-7.500 1.500-1 2-1 4-3 5.500-2 1.500-5 2-8 1.500 2.500 2 5 2.500 7 2.500V21h2.500M13 15l1 3-1 3h2.500M14.500 11.500c1-.5 1.500-1.500 1.500-3h5.500V6zM15.500 11l2 1M17 4.800v.01M16.500 8.500l1-1 1 1 1-1 1 1'),
  big('greatneck', 'Great long-neck', 'uncommon', 'Seven of them walk round the meadow under the waterfall of Fernwood', 'M21 3.500c-1.500-1.500-4-1-4 1.500 0 4-1 6-4 6-4 0-6 1-7.500 4L2 17.500h3.500M5.500 16v5M8.500 17.500V21M13 17.500V21M16 16v5M6 16.500c3.500 1.500 7 1.500 10 0 2.500-2 3-5 2.800-9.500L22.500 6zM19.500 4.500v.01'),
  big('greatglider', 'Great glider', 'common', 'Circles in the sky of Fernwood, on wings of seven metres', 'M12 10 2 6c2 4 4 6 8 7l2 4 2-4c4-1 6-3 8-7zM12 10V7.500l3-2.500-4 .5L10 8M12 17v3'),
];

// ---------------------------------------------------------------- the module
// veh: the vehicles (vehicles.js; src: one of their meshes, for its material); bodies: the solid spheres of space
export function createFernwood({ U, F, L, worlds, wd, src, bodies, lite = false }) {
  const r = wd.r, c = wd.c, lat = wd.lat, site = wd.site, V = lat.volc, group = new THREE.Group(), plants = new THREE.Group();
  const material = kitMaterial(src.material);
  const kinds = KINDS.map((K, i) => {
    const near = K.near * (lite ? 0.75 : 1), max = Math.ceil(1.35 * Math.PI * near * near * K.fill / (K.cell * K.cell)) + 12;
    const mesh = new THREE.InstancedMesh(K.geo(), material, max); mesh.count = 0; mesh.frustumCulled = false; mesh.name = 'fernwood ' + K.id; plants.add(mesh);
    return { ...K, near, max, mesh, salt: 101 + 17 * i, step: Math.min(Math.max(near * 0.045, 2.5), 16), at: new V3(1e9, 0, 0), anchor: new V3(), solids: [], caps: [], h: 0 };
  });
  const NB = 32, pool = Array.from({ length: NB }, () => { const b = { x: 0, y: -1e9, z: 0, r: 0 }; bodies.push(b); return b; });
  group.add(plants);

  // ---- the plants near the duck. du: the way to it from the world's middle; h: its height over the ball (m)
  const UP = new V3(0, 1, 0), du = new V3(), n = new V3(), v = new V3(), sc = new V3(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), m4 = new THREE.Matrix4();
  const D = [0, 0, 0], Q = [0, 0, 0], h01 = (a, b, s) => hashu(a, b, s) / 4294967296;
  function fill(K, h) {
    const s = K.cell, reach = Math.sqrt(Math.max(0, K.near * K.near - h * h)), im = K.mesh; let k = 0;
    K.solids.length = K.caps.length = 0; K.at.copy(du); K.h = h; K.anchor.copy(du).multiplyScalar(r); D[0] = du.x; D[1] = du.y; D[2] = du.z;
    if (reach > 1) for (let f = 0; f < 6; f++) {
      const m = f >> 1, sg = f & 1 ? -1 : 1, a = (m + 1) % 3, b = (m + 2) % 3, dm = D[m] * sg; if (dm < 0.35) continue;
      const u0 = D[a] / dm * r / s, v0 = D[b] / dm * r / s, half = Math.ceil(reach / s / (dm * dm)) + 1;
      for (let i = Math.floor(u0 - half); i <= u0 + half; i++) for (let j = Math.floor(v0 - half); j <= v0 + half; j++) {
        const A = i * 8 + f, x = (i + 0.1 + 0.8 * h01(A, j, K.salt)) * s / r, y = (j + 0.1 + 0.8 * h01(A, j, K.salt + 1)) * s / r;
        if (x > 1 || x < -1 || y > 1 || y < -1) continue;
        const w = 1 + x * x + y * y, l = 1 / Math.sqrt(w); Q[m] = sg * l; Q[a] = x * l; Q[b] = y * l; n.set(Q[0], Q[1], Q[2]);
        const ex = (n.x - du.x) * r, ey = (n.y - du.y) * r, ez = (n.z - du.z) * r, d2 = ex * ex + ey * ey + ez * ez; if (d2 > reach * reach) continue;
        // (the cells get smaller towards a face's corners: fewer of them are filled there; some kinds grow in thickets)
        let p = K.fill * l * l * l; if (K.clump) p *= 1 + 0.75 * Math.sin(n.x * r / 17 + 2 * Math.sin(n.y * r / 41)) * Math.sin(n.z * r / 19 + 2 * Math.sin(n.x * r / 37));
        if (h01(A, j, K.salt + 2) > p) continue;
        const c0 = n.dot(site.n0); if (c0 > 0.99) { const d0 = n.dot(site.w) * r / c0, s0 = n.dot(site.side) * r / c0; if (K.keep(d0, s0) || clear(d0, s0, K.size === undefined ? 2 : K.size)) continue; }
        const R = radiusAt(n.x, n.y, n.z, r, lat); if (R > r + 75) continue;   // (the volcano is bare)
        if (K.flat && !level(R, K.flat)) continue;
        const z = h01(A, j, K.salt + 3), d = Math.sqrt(d2 + h * h), e = Math.min(1, Math.max(0, (K.near - d) / (0.16 * K.near))), size = (K.s[0] + (K.s[1] - K.s[0]) * z * (K.id === 'rock' ? z : 1)) * e;
        if (size < 0.03 || k >= K.max) continue;
        q.setFromUnitVectors(UP, n).multiply(qy.setFromAxisAngle(UP, TAU * h01(A, j, K.salt + 4)));
        im.setMatrixAt(k++, m4.compose(v.copy(n).multiplyScalar(R - 0.05).sub(K.anchor), q, sc.set(size, size, size)));
        if (K.bouncy && d < 40) { v.setFromMatrixPosition(m4).add(K.anchor); for (const [cx, cz, ch] of CLUMP) K.caps.push({ u: new V3(cx, ch, cz).applyMatrix4(m4).add(K.anchor).add(c), R: 0.62 * ch * size, h: ch * size }); }
        if (K.solid && d < 34 + K.solid) K.solids.push({ u: n.clone().multiplyScalar(R + K.high * size).add(c), r: K.solid * size, d });
      }
    }
    im.count = k; im.instanceMatrix.needsUpdate = true;
  }
  // is the ground as high m metres off, four ways round n?
  const n4 = new V3(), ax = new V3(), bx = new V3();
  function level(R, m) { ax.crossVectors(n, Math.abs(n.y) < 0.9 ? UP : n4.set(1, 0, 0)).normalize(); bx.crossVectors(n, ax); for (let k = 0; k < 4; k++) { n4.copy(n).addScaledVector(k & 1 ? ax : bx, (k & 2 ? m : -m) / r).normalize(); if (Math.abs(radiusAt(n4.x, n4.y, n4.z, r, lat) - R) > 0.06) return false; } return true; }
  let turn = 0; const near = [], caps = [];
  function grow(pU) {
    du.copy(pU).sub(c); const l = du.length(); du.multiplyScalar(1 / l); const h = Math.max(0, l - radiusAt(du.x, du.y, du.z, r, lat)); let left = 2, fresh = false;
    for (let i = 0; i < kinds.length; i++) {
      const K = kinds[(i + turn) % kinds.length], moved = K.at.distanceTo(du) * r + Math.abs(h - K.h), far = moved > K.near * 0.5;
      if (moved < K.step || (h > K.near && K.h > K.near) || (!far && left-- <= 0)) continue;
      fill(K, h); fresh = true;
    }
    turn++;
    if (fresh) { near.length = 0; caps.length = 0; for (const K of kinds) { near.push(...K.solids); caps.push(...K.caps); } for (const o of scene.solids) { o.d = o.u.distanceTo(pU); if (o.d < 40) near.push(o); } for (const o of scene.caps) if (o.u.distanceTo(pU) < 60) caps.push(o); near.sort((a, b) => a.d - b.d); near.length = Math.min(near.length, NB); }
  }

  // ---- the places
  const scene = createFernScene({ U, F, wd, src, bodies, lite }); group.add(scene.group); scene.trunks = near;

  // ---- the sky, the smoke
  const uAmount = { value: 0 }, sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), worldMaterial({ vert: SKY_VERT, frag: SKY_FRAG, uniforms: { ...U, uAmount }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }));
  // (drawn after the comets, glow.js, 6: by day their bright heads and tails looked like more suns. Before the smoke, 7)
  sky.name = 'fernwood sky'; sky.frustumCulled = false; sky.renderOrder = 6.5; sky.visible = false; group.add(sky);
  const lakeU = site.m.clone().multiplyScalar(V.lake + 1.5).add(c), lakeR = lakeRadius(V);
  const plume = createPlume(U, F, { footU: lakeU, axisU: site.m.clone(), height: 1500, r0: 0.5 * lakeR, r1: 380, lakeR, embers: lite ? 120 : 260, fade: [60, 140] });
  group.add(plume.mesh, plume.embers);

  // ---- the long-neck and the creatures
  const home = site.near(HOME[0], HOME[1]), long = createLongneck({ F, wd, src, bodies, home, heading: site.side.clone().multiplyScalar(-1).addScaledVector(site.w, -0.25) });
  group.add(long.group);
  const ground = (dir) => dir.clone().multiplyScalar(radiusAt(dir.x, dir.y, dir.z, r, lat)).add(c);
  const startU = ground(site.n0), fauna = createFauna(U, F, worlds, L, { cast: FERN_CAST, models: FERN_MODELS, cell: 100, avoid: (dir) => avoid(dir), keep: [{ u: startU, r: 12 }, { u: ground(home), r: 14 }],
    herds: HERDS.map(([id, count, d, s]) => ({ id, count, n0: site.near(d, s) })) });
  group.add(fauna.group);
  const where = (dir, f) => { const c0 = dir.dot(site.n0); return c0 > 0.985 && f(dir.dot(site.w) * r / c0, dir.dot(site.side) * r / c0); }, avoid = (dir) => where(dir, (d, s) => waterAt(d, s) < 1.5 || tarAt(d, s) < 2);
  const fauna2 = createFauna(U, F, worlds, L, { cast: FERN_CAST2, models: FERN_MODELS2, cell: 104, salt: 60, avoid, keep: [{ u: startU, r: 12 }, { u: ground(home), r: 14 }], herds: HERDS2.map(([id, count, d, s]) => ({ id, count, n0: site.near(d, s) })) });
  group.add(fauna2.group);

  // the rim of the crater, on the side of the clearing: the edge itself, with the lake below
  const rim = (() => { let best = 0, bR = 0; for (let d = 0; d < 400; d += 0.5) { n.copy(site.m).multiplyScalar(Math.cos(d / r)).addScaledVector(v.copy(site.n0).addScaledVector(site.m, -site.n0.dot(site.m)).normalize(), Math.sin(d / r)); const R = radiusAt(n.x, n.y, n.z, r, lat); if (R > bR) { bR = R; best = d; } } return best; })();
  const rimDir = site.m.clone().multiplyScalar(Math.cos((rim + 0.5) / r)).addScaledVector(v.copy(site.n0).addScaledVector(site.m, -site.n0.dot(site.m)).normalize(), Math.sin((rim + 0.5) / r)).normalize();
  const spots = { start: startU, view: ground(site.near(300, 0)), rim: ground(rimDir), lake: lakeU, home };

  const g = new V3(), p0 = new V3(), p1 = new V3(); let warm = true, inFrame = null;
  // the long-neck in the picture: its middle and its height on the screen (parts of 1), or null
  function framed(camera) {
    if (!long.group.visible) return null;
    p0.copy(long.car.pos).project(camera); p1.set(0, 9, 0).applyQuaternion(long.group.quaternion).add(long.car.pos).project(camera);
    if (p0.z > 1 || p1.z > 1 || p0.z < -1) return null;
    const x = 0.25 * (p0.x + p1.x) + 0.5, y0 = 0.5 - 0.5 * p0.y, y1 = 0.5 - 0.5 * p1.y;
    return x < 0.05 || x > 0.95 || y0 + y1 < 0 || y0 + y1 > 2 ? null : { x, y: (y0 + y1) / 2, h: Math.abs(y0 - y1) };
  }
  // the big ones of the scene in the picture: the T-rex, the nearest of the great herd, the nearest glider
  const a0 = new V3(), a1 = new V3(), BIG = FERN_BIG.map((entry, i) => ({ entry, o: [scene.rex, scene.herd, scene.sky][i], reach: [120, 260, 170][i] }));
  function bigIn(camera) {
    const out = []; for (const b of BIG) {
      if (!b.o.visible || b.o.near > b.reach) continue; a0.copy(b.o.pos).project(camera); a1.copy(b.o.pos); a1.y += b.o.tall; a1.project(camera); if (a0.z > 1 || a1.z > 1 || a0.z < -1) continue;
      const px = 0.25 * (a0.x + a1.x) + 0.5, y0 = 0.5 - 0.5 * a0.y, y1 = 0.5 - 0.5 * a1.y; if (px > 0.05 && px < 0.95 && y0 + y1 > 0 && y0 + y1 < 2) out.push({ c: b.entry, x: px, y: (y0 + y1) / 2, h: Math.abs(y0 - y1) });
    } return out;
  }
  let bigSeen = [];
  // once a frame, after the game has moved; nw, nd: the world nearest the camera, how far its ground is
  function update(dt, camera, camU, pU, P, cur, nw, nd, time) {
    const here = !!cur && cur.id === wd.id, close = here && nw === wd && nd < 1500;
    plants.visible = close || warm;
    if (close) grow(pU);
    scene.update(dt, time, close, pU, camU); bigSeen = close ? bigIn(camera) : [];
    if (plants.visible) for (const K of kinds) { K.mesh.visible = K.mesh.count > 0; if (!K.mesh.visible) continue; F.toGame(K.mesh.position.copy(K.anchor).add(c)); if (F.turned) K.mesh.quaternion.copy(F.q); else K.mesh.quaternion.identity(); }
    for (let i = 0; i < NB; i++) { const b = pool[i], s = close ? near[i] : null; if (s) { F.toGame(g.copy(s.u)); b.x = g.x; b.y = g.y; b.z = g.z; b.r = s.r; } else { b.y = -1e9; b.r = 0; } }
    const t = Math.min(1, Math.max(0, (6000 - nd) / 4500)); uAmount.value = nw === wd ? t * t * (3 - 2 * t) : 0; sky.visible = uAmount.value > 0.004 || warm;
    plume.update(camera, camU);
    long.update(dt, camera, here, time, P.pos);
    if (here && long.group.visible) { up.set(0, 2.4, 0).applyQuaternion(long.group.quaternion).add(long.car.pos); const s = U.uCars.value[3]; if (!s.w) s.set(up.x, up.y, up.z, 1.9); }   // its shadow
    fauna.update(dt, camera, camU, pU, P, nw === wd ? wd : null, nd, time);
    fauna2.update(dt, camera, camU, pU, P, nw === wd ? wd : null, nd, time);
    inFrame = here && long.car.near < 60 ? framed(camera) : null;
    if (warm) { warm = false; fauna.warm(); fauna2.warm(); }
  }
  const up = new V3();
  // the creatures of all the worlds, for the game's list and album: the other worlds' (a), then Fernwood's
  function join(a) {
    const b = fauna.api, b2 = fauna2.api, entry = LONGNECK, list = [...a.list, ...b.list, entry, ...b2.list, ...FERN_BIG], none = [];
    return { list, get near() { const l = inFrame && !long.car.ridden ? [entry.id] : none; return b.near.length || b2.near.length || l.length || bigSeen.length ? [...a.near, ...b.near, ...b2.near, ...l, ...bigSeen.map((o) => o.c.id)] : a.near; },
      inView(camera, W, H) { const o = [...a.inView(camera, W, H), ...b.inView(camera, W, H), ...b2.inView(camera, W, H)], e = framed(camera); if (e && e.h > 0.06 && long.car.near < 200) o.push({ c: entry, px: e.x * W, py: e.y * H, ph: e.h * H });
        for (const g of bigIn(camera)) if (g.h > 0.03) o.push({ c: g.c, px: g.x * W, py: g.y * H, ph: g.h * H }); return o; },
      nearest: (id, u, t) => a.nearest(id, u, t) || b.nearest(id, u, t) || b2.nearest(id, u, t), get live() { return a.live + b.live + b2.live; }, get tris() { return a.tris + b.tris + b2.tris; }, get pool() { return [...a.pool, ...b.pool, ...b2.pool]; } };
  }
  return { group, update, join, scene, caps, long, spots, site, world: wd, kinds, warped: long.warped };
}
