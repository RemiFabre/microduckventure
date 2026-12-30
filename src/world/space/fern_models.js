// ============================================================================
// The big things of Fernwood, drawn by code with fern_kit.js: the giant tree, mushrooms, old bones, the calm spots' stone,
// fossils, the rare egg and who hatches from it, the T-rex and the great gliders.
// ============================================================================
import * as THREE from 'three';
import { kit } from './fern_kit.js';

const V3 = THREE.Vector3, { sin, cos, PI, abs } = Math, TAU = 2 * PI;
const BARK = [0.20, 0.115, 0.065], BARK2 = [0.28, 0.165, 0.09], LEAF = [0.05, 0.20, 0.06], LEAF2 = [0.11, 0.33, 0.08], MOSS = [0.17, 0.36, 0.07];
const BONE = [0.84, 0.79, 0.66], BONE2 = [0.66, 0.60, 0.47], DARK = [0.03, 0.03, 0.035], WHITE = [0.95, 0.95, 0.95], CREAM = [0.92, 0.82, 0.62];

// a giant tree, 60 m tall: roots like walls, a trunk 7 m wide, crowns in rounds
export function giantTree() {
  const B = kit(), bark = (n, p) => (p.y < 7 && n.y > 0.05 ? MOSS : sin(p.x * 3 + sin(p.y * 0.4) * 2) * sin(p.z * 3.1) > 0.25 ? BARK2 : BARK);
  B.limb([0, 0, 0], [0.4, 9, 0], 3.7, 2.7, bark, 7, 12); B.limb([0.4, 9, 0], [0, 30, 0.5], 2.7, 1.9, bark, 7, 11); B.limb([0, 30, 0.5], [0.3, 55, 0], 1.9, 0.6, bark, 7, 8);
  for (let k = 0; k < 7; k++) { const a = k * TAU / 7 + 0.2, l = 6.6 + 1.3 * sin(k * 2.3); B.limb([sin(a) * l, -0.5, cos(a) * l], [sin(a) * 1.9, 6.4 + (k % 3), cos(a) * 1.9], 0.55, 1.25, bark, 7, 6); }
  for (let k = 0; k < 9; k++) { const a = k * 2.4, y = 26 + k * 3, l = 9.5 - k * 0.55, x = sin(a) * l, z = cos(a) * l; B.limb([0.1, y, 0.3], [x, y + 3.2, z], 0.75, 0.3, BARK, 7, 5);
    B.egg(x, y + 4, z, 6.2 - k * 0.3, 1.9, 6.2 - k * 0.3, (n) => (n.y > 0.15 ? LEAF2 : LEAF), 1, 10, 5, 0.12 * sin(k * 3)); }
  B.egg(0.2, 57, 0, 7, 3, 7, (n) => (n.y > 0.15 ? LEAF2 : LEAF), 1, 11, 6);
  for (let k = 0; k < 10; k++) { const a = k * 2.1 + 0.5, y = 24 + (k * 7) % 19, x = sin(a) * 4.6, z = cos(a) * 4.6; B.limb([x, y, z], [x + 0.4, y - 8 - (k % 3) * 2, z], 0.06, 0.05, MOSS, 1, 3); }   // hanging vines
  return B.done();
}
// a mushroom 1 m high, its cap 0.62 m wide each way
export function shroom(cap = [0.85, 0.20, 0.10], spot = [0.97, 0.90, 0.75]) {
  const B = kit(); B.limb([0.03, -0.03, 0], [0, 0.45, 0], 0.15, 0.10, CREAM, 1, 9); B.limb([0, 0.45, 0], [0, 0.78, 0], 0.10, 0.12, CREAM, 1, 9);
  B.limb([0, 0.60, 0], [0, 0.64, 0], 0.19, 0.10, WHITE, 1, 9);
  const g = new THREE.SphereGeometry(1, 20, 7, 0, TAU, 0, PI / 2);
  B.add(g, (n, p) => (sin(p.x * 17 + 1) * sin(p.z * 19 + 2) > 0.55 ? spot : cap), 0, new THREE.Matrix4().makeScale(0.62, 0.30, 0.62).setPosition(0, 0.70, 0));
  B.add(new THREE.ConeGeometry(0.62, 0.10, 20, 1, true).rotateX(PI), (n, p) => (sin(Math.atan2(p.x, p.z) * 30) > 0 ? CREAM : [0.74, 0.60, 0.44]), 1, new THREE.Matrix4().setPosition(0, 0.66, 0));
  return B.done();
}
// a great skeleton half buried, 20 m long, its ribs a tunnel to walk through; the head at -z
export function bones() {
  const B = kit();
  for (let k = 0; k < 9; k++) {
    const z = -5 + k * 1.75, h = 5.2 * sin((k + 1.4) / 10.6 * PI) + 0.6, w = 0.62 * h + 0.5;
    for (const s of [-1, 1]) { let p = [s * w * 0.92, -0.4, z]; for (let i = 1; i < 7; i++) { const a = i / 6 * 1.35, o = [s * w * cos(a) * (1 + 0.12 * sin(a * 2)), h * sin(a), z + 0.35 * sin(a)]; if (k === 6 && s > 0 && i > 3) break; B.limb(p, o, 0.24 - 0.016 * i, 0.225 - 0.016 * i, i & 1 ? BONE : BONE2, 7, 6); p = o; } }
    B.egg(0, h + 0.05, z + 0.4, 0.42, 0.36, 0.6, BONE, 7, 7, 5); B.limb([0, h + 0.2, z + 0.4], [0, h + 0.9, z + 0.75], 0.17, 0.05, BONE2, 7, 5);
  }
  for (let k = 0; k < 7; k++) B.egg(0.25 * k * k * 0.3, 0.55 - 0.1 * k, 11.4 + k * 1.25, 0.45 - 0.045 * k, 0.4 - 0.04 * k, 0.55, k & 1 ? BONE2 : BONE, 7, 7, 5);
  // the skull, resting on its chin
  B.egg(0.5, 1.5, -9.6, 1.35, 1.25, 1.6, BONE, 7, 12, 8); B.egg(0.6, 0.95, -11.6, 0.95, 0.75, 1.7, BONE, 7, 11, 7); B.limb([0.1, 1.1, -8.2], [0, 2.1, -5.6], 0.45, 0.35, BONE2, 7, 7);
  for (const s of [-1, 1]) { B.egg(0.5 + s * 1.05, 1.95, -10.2, 0.42, 0.46, 0.5, DARK, 7, 9, 6); B.egg(0.6 + s * 0.5, 1.35, -12.95, 0.17, 0.16, 0.2, DARK, 7, 6, 4); B.limb([0.5 + s * 1.1, 2.1, -9], [0.5 + s * 1.7, 3.4, -7.6], 0.4, 0.06, BONE2, 7, 7); }
  for (let k = 0; k < 5; k++) for (const s of [-1, 1]) B.limb([0.6 + s * 0.75, 0.6, -12.6 + k * 0.5], [0.6 + s * 0.8, 0.1, -12.6 + k * 0.5], 0.12, 0.03, WHITE, 0, 5);
  return B.done();
}
// a flat stone to stop at, small ones and flowers round it
export function seat() {
  const B = kit(); B.egg(0, 0.02, 0, 1.55, 0.2, 1.25, (n) => (n.y > 0.8 ? [0.44, 0.43, 0.38] : [0.30, 0.30, 0.27]), 7, 12, 6); B.egg(-0.9, 0.05, 0.5, 0.6, 0.2, 0.5, MOSS, 1, 8, 5);
  for (let k = 0; k < 9; k++) { const a = k * 0.7 + 0.35, r = 2.5 + 0.35 * sin(k * 5), x = sin(a) * r, z = cos(a) * r; B.egg(x, 0.08, z, 0.26, 0.17, 0.22, [0.38, 0.37, 0.33], 7, 6, 4);
    const c = [[0.95, 0.5, 0.7], [0.98, 0.85, 0.25], [0.75, 0.6, 0.98]][k % 3], fx = x * 1.18 + 0.2, fz = z * 1.18; B.limb([fx, 0, fz], [fx, 0.42, fz], 0.022, 0.018, LEAF2, 1, 3); for (let j = 0; j < 5; j++) B.egg(fx + 0.1 * sin(j * 1.257), 0.45, fz + 0.1 * cos(j * 1.257), 0.075, 0.03, 0.075, c, 1, 5, 3); B.egg(fx, 0.47, fz, 0.05, 0.04, 0.05, [0.98, 0.8, 0.2], 1, 5, 3); }
  return B.done();
}
// a coiled shell turned to golden stone, standing on its edge, about 1.2 m wide
export function fossil() {
  const B = kit(); let p = null;
  for (let k = 0; k <= 44; k++) { const a = k * 0.36, r = 0.05 + 0.0105 * k, t = 0.035 + 0.0042 * k, o = [r * cos(a), r * sin(a), 0]; if (p) B.limb([p[0], p[1], 0], o, p[2], t, k & 1 ? [0.95, 0.62, 0.16] : [0.62, 0.33, 0.09], 3, 7, k < 44); p = [o[0], o[1], t]; }
  return B.done();
}
const speckle = (n, p) => (sin(p.x * 9 + 1) * sin(p.y * 8) * sin(p.z * 9 + 2) > 0.22 ? [0.98, 0.62, 0.12] : [0.62, 0.86, 0.95]);
export function rareEgg() { const B = kit(); B.egg(0, 0.62, 0, 0.5, 0.68, 0.5, speckle, 2, 18, 12); for (let k = 0; k < 12; k++) { const a = k * TAU / 12; B.limb([sin(a) * 0.62, 0.02, cos(a) * 0.62], [sin(a + 0.6) * 0.7, 0.2, cos(a + 0.6) * 0.7], 0.1, 0.07, [0.42, 0.29, 0.12], 7, 5); } return B.done(); }
// who hatches from it: a round little dinosaur, a piece of shell for a hat. It looks along -z; parts: 1, 2 legs, 5 head, 6 tail
export function hatchling() {
  const B = kit(), c = [0.25, 0.62, 0.86], belly = [0.96, 0.90, 0.72], coat = (n) => (n.y < -0.35 ? belly : c);
  B.egg(0, 0.46, 0.05, 0.24, 0.25, 0.34, coat, 1, 12, 8, 0.2); for (let k = 0; k < 4; k++) B.egg(0, 0.72 - 0.07 * k * k * 0.5, 0.02 + k * 0.13, 0.035, 0.07, 0.05, [0.98, 0.62, 0.12], 1, 5, 4);
  [-1, 1].forEach((s, i) => { B.part(i + 1, s * 0.13, 0.36, 0.08); B.egg(s * 0.15, 0.32, 0.08, 0.10, 0.15, 0.13, c, 1, 7, 5); B.limb([s * 0.15, 0.24, 0.08], [s * 0.15, 0.03, 0.04], 0.055, 0.045, c, 1, 6); B.egg(s * 0.15, 0.03, -0.04, 0.07, 0.035, 0.12, [0.98, 0.62, 0.12], 1, 6, 4); });
  B.part(); for (const s of [-1, 1]) B.limb([s * 0.17, 0.5, -0.2], [s * 0.2, 0.38, -0.34], 0.035, 0.025, c, 1, 5);
  B.part(6, 0, 0.42, 0.3); B.limb([0, 0.44, 0.28], [0, 0.40, 0.66], 0.13, 0.06, c, 1, 7); B.limb([0, 0.40, 0.66], [0, 0.5, 0.92], 0.06, 0.01, c, 1, 6);
  B.part(5, 0, 0.62, -0.18); B.limb([0, 0.56, -0.16], [0, 0.82, -0.28], 0.13, 0.12, c, 1, 8); B.egg(0, 0.93, -0.36, 0.22, 0.2, 0.25, c, 1, 12, 8); B.egg(0, 0.86, -0.56, 0.13, 0.10, 0.12, belly, 1, 8, 6);
  for (const s of [-1, 1]) { B.egg(s * 0.16, 0.98, -0.46, 0.075, 0.09, 0.07, WHITE, 0, 8, 6); B.egg(s * 0.18, 0.98, -0.51, 0.045, 0.058, 0.04, DARK, 0, 7, 5); }
  B.add(new THREE.SphereGeometry(1, 12, 5, 0, TAU, 0, PI * 0.45), speckle, 0, new THREE.Matrix4().makeScale(0.23, 0.22, 0.23).setPosition(0, 0.98, -0.33));
  return B.done();
}

// ---- the T-rex, 7 m tall: big, round-cheeked, curious. It looks along -z.
// Parts: 1, 2 the legs, 3 the arms, 5 the neck and head, 6 the tail, 7 the lower jaw (about the same point as the head)
export function rex() {
  const B = kit(), skin = [0.62, 0.27, 0.10], back = [0.24, 0.12, 0.09], belly = [0.93, 0.78, 0.52], toe = [0.90, 0.82, 0.66];
  const coat = (n, p) => (n.y < -0.42 ? belly : n.y > -0.05 && sin(p.z * 3.4 + 0.8 * sin(p.x * 2.5)) > 0.45 ? back : skin);
  B.egg(0, 4.35, 0.25, 1.22, 1.38, 2.05, coat, 1, 22, 14, 0.16); B.egg(0, 4.75, -1.45, 1.05, 1.18, 1.35, coat, 1, 18, 12, 0.35);
  [-1, 1].forEach((s, i) => {
    B.part(i + 1, s * 0.95, 4.1, 0.5);
    B.egg(s * 1.05, 3.55, 0.45, 0.68, 1.35, 1.0, coat, 1, 14, 9, -0.2); B.limb([s * 1.1, 2.8, 0.1], [s * 1.1, 1.45, 0.95], 0.56, 0.34, skin, 1, 10); B.egg(s * 1.1, 1.42, 0.96, 0.34, 0.34, 0.34, skin, 1, 8, 6);
    B.limb([s * 1.1, 1.45, 0.95], [s * 1.1, 0.25, 0.3], 0.33, 0.30, skin, 1, 9); B.egg(s * 1.1, 0.2, 0.0, 0.45, 0.22, 0.62, skin, 1, 10, 6);
    for (const t of [-0.34, 0, 0.34]) { B.egg(s * 1.1 + t, 0.15, -0.55, 0.17, 0.16, 0.34, skin, 1, 7, 5); B.egg(s * 1.1 + t, 0.12, -0.86, 0.09, 0.09, 0.15, toe, 0, 6, 4); }
  });
  B.part(3, 0, 4.4, -2.1);
  for (const s of [-1, 1]) { B.limb([s * 0.85, 4.45, -2.15], [s * 0.95, 3.85, -2.6], 0.2, 0.15, skin, 1, 7); B.limb([s * 0.95, 3.85, -2.6], [s * 0.8, 3.75, -3.0], 0.14, 0.10, skin, 1, 6); for (const t of [-0.07, 0.07]) B.egg(s * 0.8 + t, 3.72, -3.08, 0.05, 0.05, 0.1, toe, 0, 5, 4); }
  B.part(5, 0, 5.1, -2.0);
  const neck = [[0, 4.95, -1.75, 1.02], [0, 5.75, -2.45, 0.84], [0, 6.35, -3.05, 0.76]];
  for (let i = 0; i < 2; i++) { const a = neck[i], b = neck[i + 1]; B.limb(a, b, a[3], b[3], coat, 1, 16); B.egg(b[0], b[1], b[2], b[3], b[3], b[3], coat, 1, 16, 10); }
  B.egg(0, 6.65, -3.65, 0.88, 0.76, 1.12, coat, 1, 18, 12); B.egg(0, 6.5, -4.75, 0.66, 0.50, 1.05, coat, 1, 16, 10, -0.06); B.egg(0, 6.42, -5.45, 0.52, 0.42, 0.48, skin, 1, 12, 8);
  for (const s of [-1, 1]) {
    B.egg(s * 0.62, 7.05, -4.0, 0.25, 0.27, 0.27, WHITE, 0, 12, 9); B.egg(s * 0.72, 7.05, -4.14, 0.16, 0.19, 0.17, [0.95, 0.62, 0.10], 0, 10, 8); B.egg(s * 0.78, 7.06, -4.22, 0.10, 0.13, 0.11, DARK, 0, 8, 6);
    B.egg(s * 0.60, 7.27, -3.98, 0.30, 0.13, 0.36, back, 1, 9, 6, 0.1); B.egg(s * 0.72, 6.42, -3.9, 0.26, 0.24, 0.34, [0.86, 0.42, 0.22], 1, 9, 6); B.egg(s * 0.2, 6.72, -5.72, 0.07, 0.06, 0.08, DARK, 1, 6, 4);
    for (let k = 0; k < 5; k++) B.limb([s * (0.50 - 0.03 * k), 6.16, -4.35 - k * 0.27], [s * (0.50 - 0.03 * k), 5.96, -4.35 - k * 0.27], 0.075, 0.02, CREAM, 0, 6);   // blunt little teeth
  }
  for (let k = 0; k < 5; k++) B.egg(0, 7.32 - 0.13 * k, -3.6 + k * 0.42, 0.12, 0.17, 0.2, back, 1, 6, 5);
  B.part(7, 0, 5.1, -2.0); B.egg(0, 6.02, -4.35, 0.58, 0.27, 1.25, (n) => (n.y > 0.35 ? [0.86, 0.34, 0.32] : belly), 1, 14, 8, -0.04); B.egg(0, 6.0, -3.45, 0.62, 0.36, 0.5, skin, 1, 10, 7);
  B.part(6, 0, 4.4, 1.7);
  const tail = [[0, 4.35, 1.3, 1.12], [0, 4.3, 3.2, 0.78], [0, 4.45, 5.2, 0.46], [0, 4.8, 7.0, 0.22], [0, 5.2, 8.6, 0.05]];
  for (let i = 0; i < 4; i++) { const a = tail[i], b = tail[i + 1]; B.limb(a, b, a[3], b[3], coat, 1, 13); if (i < 3) B.egg(b[0], b[1], b[2], b[3], b[3], b[3], coat, 1, 12, 7); }
  return B.done();
}

// ---- a great glider (a pterodactyl), wings 7 m across. It flies along +x, so that its wings (parts 1 and 2) beat about x; 5 the head
export function glider() {
  const B = kit(), c = [0.30, 0.20, 0.42], sail = [0.86, 0.46, 0.30], sail2 = [0.66, 0.30, 0.28], belly = [0.92, 0.82, 0.66], UP = new V3(0, 1, 0), DN = new V3(0, -1, 0);
  B.egg(0, 0, 0, 0.85, 0.26, 0.28, (n) => (n.y < -0.3 ? belly : c), 1, 12, 8);
  [-1, 1].forEach((s, i) => {
    B.part(i + 1, 0, 0.08, s * 0.2);
    const edge = [[0.55, 0.12, s * 0.2], [0.95, 0.24, s * 1.25], [0.55, 0.28, s * 2.3], [-0.45, 0.2, s * 3.55]], back = [[-0.75, 0.02, s * 0.2], [-0.55, 0.06, s * 1.2], [-0.42, 0.12, s * 2.2], [-0.47, 0.2, s * 3.55]];
    for (let k = 0; k < 3; k++) {
      B.limb(edge[k], edge[k + 1], 0.085 - 0.018 * k, 0.065 - 0.018 * k, c, 1, 5);
      const a = new V3(...edge[k]), b = new V3(...edge[k + 1]), e = new V3(...back[k]), f = new V3(...back[k + 1]), q = k & 1 ? sail2 : sail;
      B.leaf(a.clone(), b.clone(), e.clone(), UP, q); if (k < 2) B.leaf(b.clone(), f.clone(), e.clone(), UP, q);
    }
  });
  B.part(5, 0.75, 0.05, 0); B.limb([0.7, 0.05, 0], [1.25, 0.28, 0], 0.15, 0.11, c, 1, 7); B.egg(1.4, 0.34, 0, 0.27, 0.16, 0.15, c, 1, 9, 6); B.limb([1.55, 0.33, 0], [2.4, 0.2, 0], 0.11, 0.015, [0.98, 0.72, 0.2], 1, 6); B.limb([1.35, 0.42, 0], [0.75, 0.86, 0], 0.09, 0.02, [0.95, 0.35, 0.2], 1, 5);
  for (const s of [-1, 1]) { B.egg(1.5, 0.4, s * 0.12, 0.05, 0.055, 0.04, WHITE, 0, 6, 5); B.egg(1.52, 0.4, s * 0.15, 0.03, 0.035, 0.025, DARK, 0, 5, 4); B.part(); B.limb([-0.6, -0.05, s * 0.12], [-1.25, -0.06, s * 0.2], 0.06, 0.02, c, 1, 4); B.part(5, 0.75, 0.05, 0); }
  B.part(); B.limb([-0.75, 0, 0], [-1.2, 0.03, 0], 0.09, 0.02, c, 1, 5);
  return B.done();
}
export function bubble() { return kit().egg(0, 0, 0, 1, 1, 1, [0.03, 0.022, 0.018], 0, 12, 8).done(); }
// a pond: still water, pale round leaves on it, stones round it, a flower
export function pond() {
  const B = kit(); B.add(new THREE.CylinderGeometry(5, 5, 0.02, 26, 1, false).translate(0, 0.13, 0), (n, p) => (hypot2(p) > 20 ? [0.05, 0.20, 0.17] : [0.03, 0.17, 0.19]), 2);
  for (let k = 0; k < 17; k++) { const a = k * TAU / 17, r = 5 + 0.3 * sin(k * 4); B.egg(sin(a) * r, 0.05, cos(a) * r, 0.85 + 0.25 * sin(k * 7), 0.32 + 0.12 * sin(k * 3), 0.7, (n) => (n.y > 0.75 && k % 3 ? MOSS : [0.32, 0.31, 0.28]), 7, 8, 5); }
  for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 1.1 + 0.36 * k; B.egg(sin(a) * r, 0.16, cos(a) * r, 0.62, 0.025, 0.55, k & 1 ? LEAF2 : [0.20, 0.44, 0.12], 1, 9, 4); if (k % 3 === 0) for (let j = 0; j < 6; j++) B.egg(sin(a) * r + 0.14 * sin(j * 1.047), 0.26, cos(a) * r + 0.14 * cos(j * 1.047), 0.11, 0.05, 0.11, [0.98, 0.72, 0.86], 1, 5, 4); }
  return B.done();
}
const hypot2 = (p) => p.x * p.x + p.z * p.z;
// a ring of mushrooms, the tallest 3.6 m: the caps the duck can bounce on are CLUMP (x, z, height)
export const CLUMP = [[0, 0, 3.6], [2.7, 0.9, 2.2], [-1.6, 2.4, 1.6], [-2.4, -1.5, 2.7], [1.4, -2.5, 1.2]];
export function clump() {
  const B = kit(), cols = [[0.80, 0.13, 0.07], [0.95, 0.50, 0.10], [0.36, 0.20, 0.62]];
  CLUMP.forEach(([x, z, h], i) => { const g = shroom(cols[i % 3]), p = g.attributes.position, C = g.attributes.aC; let j = 0; const G = new THREE.BufferGeometry(); G.setAttribute('position', p); G.setAttribute('normal', g.attributes.normal);
    B.add(G, () => { const k = j++; return [C.getX(k), C.getY(k), C.getZ(k)]; }, 1, new THREE.Matrix4().makeScale(h, h, h).setPosition(x, 0, z)); });
  return B.done();
}
// a dead tree's log, for the tar pit
export function log() { const B = kit(); B.limb([-3, 0.1, 0], [0.4, 0.7, 0.3], 0.42, 0.34, BARK2, 7, 9, false); B.limb([0.4, 0.7, 0.3], [2.8, 1.6, 0.2], 0.34, 0.2, BARK, 7, 8, false); B.limb([0.6, 0.8, 0.3], [1, 2.4, 1.1], 0.15, 0.05, BARK, 7, 5); return B.done(); }
