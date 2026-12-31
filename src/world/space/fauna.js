import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, DEPTH_GLSL, KM } from './common.js';
import { radiusAt, volcanoR, lakeRadius, hashu } from './surface.js';
import { onRiver } from './rivers.js';
import { modeller } from '../../game/creatures.js';
import { damp, clamp, sstep } from '../../core/math.js';

const { sin, cos, abs, hypot, sqrt, atan2, floor, min, max, PI } = Math, TAU = 2 * PI;
const HEAD = 1, LEG_A = 2, LEG_B = 3, ARM = 4, TAIL = 5, FLUKE = 6, FIN = 7, DOT = 9;   // moving parts: how each moves is in the vertex shader
const FL = 14, FM = 15;                 // floats per vertex: the modeller's (position, normal, colour, pivot, part, glow), and mine (+ the slot)
const CUBE = 110;
const BLACK = [0.015, 0.015, 0.02], WHITE = [0.95, 0.95, 0.95];

// ---------------------------------------------------------------- the cast
// world: where it lives (null: among the stars); slots: how many can show at once; share: the part of the ground's
// cubes that hold a group; n: how many together; size: scale of the model; r: room it takes and its shadow; far: drawn
// to here; go / run: metres a second; step: radians of leg per metre; leg: how far the legs swing; hop: how high it
// bounds; shy: it runs when the duck is nearer than this (0: it only steps aside); turn: how far its head turns;
// tall: the model's height (for the album's frame; a low, long one: about half its length); seen: it counts as seen
// from this near. (fly: it stays this high in the air; roam: how far it goes from its group's middle: fern_fauna.js)
export const FAUNA = [
  { id: 'cheesemouse', name: 'Cheese mouse', rarity: 'common', how: 'Nibbles its way across the Cheese Moon', world: 'cheese', slots: 5, share: 0.3, n: [2, 4],
    size: 1.5, r: 0.45, far: 130, go: 1.5, run: 6.5, step: 5.5, leg: 0.55, shy: 5, turn: 1, tall: 0.56, seen: 30,
    icon: 'M6 14.500a6 5.500 0 1 0 12 0a6 5.500 0 1 0-12 0M3.500 7.500a3 3 0 1 0 6 0a3 3 0 1 0-6 0M14.500 7.500a3 3 0 1 0 6 0a3 3 0 1 0-6 0M10 13.500v.01M14 13.500v.01M12 16.500v.01' },
  { id: 'moonhopper', name: 'Moon hopper', rarity: 'common', how: 'Bounds over the dust of the Ring Moon', world: 'moon', slots: 4, share: 0.26, n: [1, 3],
    size: 1.3, r: 0.45, far: 140, go: 1.8, run: 7, step: 3.4, leg: 0.6, hop: 0.45, shy: 6, turn: 1, tall: 1.2, seen: 30,
    icon: 'M7.500 14a4.500 4.500 0 1 0 9 0a4.500 4.500 0 1 0-9 0M10 9.800c-1.500-4-1-7.300.4-7.300s1.600 3.300 1.100 7M13 9.500c0-4 .7-7 2.100-7s1.900 3.300-.1 7.300M10.300 13.500v.01M13.700 13.500v.01M9.500 18.300 8 21.500h3M14.500 18.300 16 21.500h-3' },
  { id: 'rustbeetle', name: 'Rust beetle', rarity: 'uncommon', how: 'Trundles across the Red Moon', world: 'moon2', slots: 3, share: 0.13, n: [1, 2],
    size: 1.5, r: 0.6, far: 130, go: 0.9, run: 3.2, step: 7, leg: 0.5, shy: 4, turn: 0.4, tall: 0.42, seen: 28,
    icon: 'M7 14a5 6.500 0 1 0 10 0a5 6.500 0 1 0-10 0M12 7.500v13M7.300 11 4 9.500M7 14.500H3.500M7.500 17.500l-3 2M16.700 11 20 9.500M17 14.500h3.500M16.500 17.500l3 2M10.500 7.800 9 4M13.500 7.800 15 4' },
  { id: 'candysnail', name: 'Candy snail', rarity: 'common', how: 'Glides over Bonbon, in no hurry at all', world: 'bonbon', slots: 3, share: 0.3, n: [1, 3],
    size: 1.4, r: 0.55, far: 130, go: 0.22, run: 0.22, step: 6, leg: 0, shy: 0, turn: 0.7, tall: 0.75, seen: 30,
    icon: 'M2.500 19.500h14c2.500 0 4-1.500 4-4V12M4 12.500a6 6 0 1 0 12 0a6 6 0 1 0-12 0M10 12.500a2.500 2.500 0 1 0 2.500 2.500M20.500 12l1-3.500M19 12l-.8-3.500' },
  { id: 'snowpuff', name: 'Snow puff', rarity: 'common', how: 'A ball of fluff on the ice of Snowball', world: 'snow', slots: 5, share: 0.3, n: [2, 4],
    size: 1.3, r: 0.45, far: 130, go: 1.2, run: 5.5, step: 7, leg: 0.5, hop: 0.12, shy: 5, turn: 0.45, tall: 0.8, seen: 30,
    icon: 'M5.500 14.500a6.500 6 0 1 0 13 0a6.500 6 0 1 0-13 0M9.800 8.800 8 4M14.200 8.800 16 4M8 3.500v.01M16 3.500v.01M9.800 13.500v.01M14.200 13.500v.01M9.500 20.500v1M14.500 20.500v1' },
  { id: 'embernewt', name: 'Ember newt', rarity: 'uncommon', how: 'Basks on the warm rock of Ember', world: 'ember', slots: 3, share: 0.13, n: [1, 2],
    size: 1.6, r: 0.6, far: 130, go: 1.1, run: 6, step: 6, leg: 0.5, shy: 5, turn: 0.8, tall: 0.6, seen: 28,
    icon: 'M12 2.500c1.600 0 2.300 1.500 1.800 3.200.9 2.800.9 5.800-.6 8.300-1.400 2.300-.6 4.600 2.300 6.500-4 .3-6-2.800-4.800-6-1-2.500-1.200-5.800-.5-8.800-.5-1.700.2-3.200 1.800-3.200zM10 8 6.500 6.500M14 8l3.500-1.500M10.300 14 7 15.500M14.200 13.500l3.300 2' },
  { id: 'pebbletortoise', name: 'Pebble tortoise', rarity: 'rare', how: 'The only one there is: it walks round Pebble', world: 'pebble', slots: 1, single: true, n: [1, 1],
    size: 1.8, r: 0.9, far: 420, go: 0.35, run: 0.35, step: 5, leg: 0.4, shy: 0, turn: 0.7, tall: 0.92, seen: 45,
    icon: 'M3.500 16.500c0-5 3.500-8.500 8-8.500s8 3.500 8 8.500zM19.300 14c1.700-.8 3.200-.2 3.200 1.100 0 1.100-1.200 1.600-3 1.400M7 16.500V20M16 16.500V20M9 9v7.500M14.500 8.700v7.800' },
  { id: 'starwhale', name: 'Star whale', rarity: 'rare', how: 'Drifts among the stars, far from any ground', world: null, slots: 2,
    size: 3.5, far: 60000, tall: 6, seen: 450,
    icon: 'M2.500 13.500c0-4 3.500-6.500 8-6.500 4 0 7 2 9 5.500l2-2.500c.5 2.500 0 4.500-1.500 6-2 2-5 3-9.500 3-5 0-8-2-8-5.500zM6.500 13v.01M10 3.500v.01M13.500 2.500v.01M16.500 4.500v.01' },
];

// ---------------------------------------------------------------- the models
// The little Reachy Minis of Lake Wampo (all round the lake): a cast of
// its own, made with the lake and never before (createFauna's opt.cast), so it is not in the game's list of
// creatures. still: it stands where it is and turns on its base; shore: only on the lake's beach, this many metres
// from the water (nearest, farthest).
export const MINIS = [
  { id: 'reachymini', name: 'Reachy Mini', rarity: 'common', how: '', world: 'wampo', slots: 14, share: 1, n: [2, 4],
    size: 1.3, r: 0.8, far: 180, go: 1, run: 1, step: 1, leg: 0, shy: 0, turn: 1.1, tall: 0.96, seen: 0, still: true, shore: [6, 70], icon: '' },
];
// a box with round edges and corners (an egg whose sides are pushed out), nu x nv facets
const roundBox = (m, c, h, col, nu = 12, nv = 8, e = 0.42) => {
  const pw = (x) => Math.sign(x) * Math.pow(abs(x), e);
  const at = (i, j) => { const u = (i / nu) * TAU + PI / nu, v = (j / nv) * PI; return [c[0] + h[0] * pw(sin(v) * sin(u)), c[1] + h[1] * pw(cos(v)), c[2] + h[2] * pw(sin(v) * cos(u))]; };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = at(i, j), q = at(i + 1, j), r = at(i, j + 1), s = at(i + 1, j + 1); if (j > 0) m.tri(p, q, r, c, col); if (j < nv - 1) m.tri(q, s, r, c, col); }
};
const MODELS = {
  // Reachy Mini, from the robot's own measures (reachy.js; millimetres, x to the front, y to its left, z up): the
  // egg of its body open at the top, the neck, the wide head, a large lens and a small one, the two antennas with
  // their springs. 260 mm to one unit: 0.96 high at the top of its head.
  reachymini(m) {
    const k = 1 / 260, P = (x, y, z) => [y * k, z * k, x * k];
    const white = [0.9, 0.9, 0.92], foot = [0.1, 0.105, 0.115], dark = [0.05, 0.052, 0.058], rim = [0.03, 0.03, 0.034], glass = [0.012, 0.014, 0.02], spring = [0.3, 0.3, 0.32], tip = [1, 0.82, 0.5];
    m.limb(P(0, 0, 0), P(0, 0, 22), 61 * k, 61 * k, foot, 12);
    m.limb(P(0, 0, 20), P(0, 0, 58), 62 * k, 77 * k, white, 12);                       // the round bottom of the egg
    m.limb(P(0, 0, 58), P(0, 0, 146), 77 * k, 73 * k, white, 12);
    m.limb(P(0, 0, 146), P(9, 0, 176), 73 * k, 58 * k, white, 12);                     // its rim, higher at the front
    m.limb(P(4, 0, 150), P(9, 0, 177), 66 * k, 50 * k, dark, 10);                      // the dark inside
    m.limb(P(0, 0, 130), P(0, 0, 176), 30 * k, 30 * k, dark, 8);                       // the neck
    m.on(HEAD, 0, 165 * k, 0);
    roundBox(m, P(-5, 0, 202), [75 * k, 46.5 * k, 46.5 * k], white);
    // the face: the large lens on its right, the small one on its left, the bridge and its camera
    for (const [y, r] of [[-32.5, 22], [32.5, 17]]) {
      m.limb(P(38, y, 202), P(45.4, y, 202), r * k, r * k, rim, 12);
      m.limb(P(45, y, 202), P(47.2, y, 202), (r - 3) * k, (r - 3.6) * k, glass, 12);
      m.shine(0.7); m.egg(...P(47.4, y + r * 0.3, 202 + r * 0.32), r * 0.13 * k, r * 0.13 * k, 0.4 * k, [1, 1, 1], 5, 3); m.shine(0);   // a glint
    }
    m.limb(P(43.5, -12, 202), P(43.5, 12, 202), 2.8 * k, 2.8 * k, rim, 4); m.limb(P(41, 0, 202), P(47.5, 0, 202), 5.2 * k, 5.2 * k, rim, 8);
    m.both((s) => {
      m.limb(P(-36, s * 55, 220), P(-36, s * 67, 220), 11 * k, 11 * k, rim, 8);        // the small motor at its foot
      m.limb(P(-36, s * 57, 226), P(-40, s * 66, 388), 2.6 * k, 2.2 * k, rim, 4);
      m.limb(P(-36.8, s * 59, 258), P(-37.4, s * 60.2, 281), 5.2 * k, 5.2 * k, spring, 6);
      m.shine(1); m.egg(...P(-40, s * 66, 390), 5 * k, 5 * k, 5 * k, tip, 5, 4); m.shine(0);
    });
  },
  cheesemouse(m) {
    const fur = [0.52, 0.47, 0.44], belly = [0.88, 0.82, 0.74], pink = [0.96, 0.6, 0.6], coat = (n) => (n[1] < -0.45 ? belly : fur);
    m.egg(0, 0.2, -0.02, 0.17, 0.16, 0.27, coat, 9, 7);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.1, 0.12, z * 0.15); m.limb([x * 0.1, 0.14, z * 0.15], [x * 0.11, 0, z * 0.16 + 0.03], 0.045, 0.035, pink, 5); }
    m.on(TAIL, 0, 0.16, -0.27); m.limb([0, 0.16, -0.25], [0.03, 0.1, -0.52], 0.03, 0.02, pink, 5); m.limb([0.03, 0.1, -0.52], [0.1, 0.16, -0.8], 0.02, 0, pink, 4);
    m.on(HEAD, 0, 0.26, 0.2); m.egg(0, 0.29, 0.3, 0.14, 0.13, 0.16, fur, 8, 6); m.limb([0, 0.27, 0.4], [0, 0.25, 0.52], 0.07, 0.02, fur, 6); m.egg(0, 0.25, 0.53, 0.028, 0.025, 0.025, pink, 5, 4);
    m.both((s) => m.egg(s * 0.13, 0.45, 0.24, 0.1, 0.1, 0.025, (n) => (n[2] > 0 ? pink : fur), 8, 5));   // round ears
    m.eyes(0.085, 0.33, 0.4, 0.032, 0.6, 0.8, false);
  },
  moonhopper(m) {
    const c = [0.74, 0.77, 0.86], belly = [0.94, 0.95, 0.98], dark = [0.3, 0.33, 0.46], pink = [0.95, 0.7, 0.75], coat = (n, p) => (n[2] > 0.3 && p[1] < 0.52 ? belly : c);
    m.egg(0, 0.38, 0, 0.19, 0.25, 0.2, coat, 9, 7, -0.25);
    m.both((s) => { m.on(s < 0 ? LEG_A : LEG_B, s * 0.12, 0.25, -0.02); m.egg(s * 0.14, 0.2, -0.03, 0.08, 0.13, 0.11, c, 6, 5); m.egg(s * 0.14, 0.035, 0.1, 0.06, 0.035, 0.2, dark, 6, 4); });   // thighs, long feet
    m.both((s) => { m.on(ARM, s * 0.15, 0.45, 0.12); m.limb([s * 0.15, 0.46, 0.12], [s * 0.13, 0.33, 0.24], 0.035, 0.025, c, 5); });
    m.on(TAIL, 0, 0.25, -0.17); m.limb([0, 0.25, -0.13], [0, 0.13, -0.42], 0.075, 0.055, c, 6); m.limb([0, 0.13, -0.42], [0, 0.2, -0.68], 0.055, 0.04, c, 6); m.egg(0, 0.23, -0.76, 0.085, 0.085, 0.13, belly, 7, 5);
    m.on(HEAD, 0, 0.6, 0.08); m.egg(0, 0.7, 0.14, 0.15, 0.14, 0.17, c, 8, 6); m.egg(0, 0.67, 0.3, 0.03, 0.025, 0.025, dark, 5, 4);
    m.both((s) => m.egg(s * 0.07, 0.98, 0.08, 0.04, 0.2, 0.025, (n) => (n[2] > 0 ? pink : c), 6, 6, 0, s * -0.18));   // tall ears
    m.eyes(0.1, 0.74, 0.24, 0.038, 0.7, 0.7, false);
  },
  rustbeetle(m) {
    const dark = [0.07, 0.04, 0.04], shell = (n, p) => (abs(p[0]) < 0.03 ? dark : sin(p[2] * 16) * sin(p[0] * 14 + 1.5) > 0.5 ? [0.13, 0.05, 0.03] : [0.8, 0.2, 0.06]);
    m.egg(0, 0.2, -0.04, 0.3, 0.2, 0.36, shell, 12, 8);
    m.egg(0, 0.12, -0.02, 0.26, 0.08, 0.32, dark, 8, 4);
    m.both((s) => { for (let k = 0; k < 3; k++) { const z = 0.2 - k * 0.2; m.on(k & 1 ? LEG_B : LEG_A, s * 0.22, 0.14, z); m.limb([s * 0.22, 0.14, z], [s * 0.4, 0.2, z * 1.2], 0.03, 0.025, dark, 4); m.limb([s * 0.4, 0.2, z * 1.2], [s * 0.48, 0, z * 1.35], 0.025, 0.01, dark, 4); } });
    m.on(HEAD, 0, 0.16, 0.3); m.egg(0, 0.16, 0.38, 0.13, 0.1, 0.11, dark, 7, 5);
    m.both((s) => { m.limb([s * 0.05, 0.2, 0.45], [s * 0.14, 0.34, 0.6], 0.015, 0.012, dark, 4); m.shine(0.6); m.egg(s * 0.14, 0.35, 0.61, 0.028, 0.028, 0.028, [1, 0.5, 0.1], 5, 4); m.shine(0); });
    m.eyes(0.075, 0.21, 0.46, 0.035);
  },
  candysnail(m) {
    const skin = [0.5, 0.9, 0.78], red = [0.95, 0.18, 0.4], cream = [0.99, 0.95, 0.9];   // (mint: pink was lost on Bonbon's pink ground)
    const swirl = (n, p) => { const y = p[1] - 0.42, z = p[2] + 0.05; return sin(atan2(y, z) * 2 + hypot(y, z) * 24) > 0 ? red : cream; };
    m.egg(0, 0.1, 0.05, 0.13, 0.1, 0.42, skin, 8, 6);          // the foot
    m.egg(0, 0.42, -0.05, 0.13, 0.3, 0.3, swirl, 16, 12);       // the shell: a lollipop
    m.on(HEAD, 0, 0.14, 0.36); m.egg(0, 0.2, 0.42, 0.11, 0.12, 0.12, skin, 7, 5);
    m.both((s) => { m.limb([s * 0.05, 0.28, 0.44], [s * 0.1, 0.5, 0.5], 0.022, 0.018, skin, 4); m.egg(s * 0.1, 0.52, 0.5, 0.042, 0.042, 0.042, WHITE, 6, 4); m.egg(s * 0.1, 0.525, 0.535, 0.024, 0.024, 0.02, BLACK, 5, 4); });
  },
  snowpuff(m) {
    const fl = [0.56, 0.7, 0.98], dark = [0.1, 0.14, 0.26], glow = [0.35, 0.85, 1];   // (blue: white was lost on the snow by day)
    m.egg(0, 0.3, 0, 0.27, 0.26, 0.27, fl, 10, 8);
    for (let k = 0; k < 7; k++) { const a = k * 0.9, y = 0.42 + 0.1 * sin(k * 2.1); m.egg(0.2 * cos(a), y, 0.2 * sin(a) - 0.04, 0.1, 0.09, 0.1, fl, 6, 4); }   // tufts
    m.both((s) => { m.on(s < 0 ? LEG_A : LEG_B, s * 0.1, 0.08, 0); m.egg(s * 0.11, 0.035, 0.06, 0.07, 0.035, 0.11, dark, 6, 4); });
    m.on(); m.eyes(0.09, 0.34, 0.235, 0.042, 0.3, 0.95, false); m.egg(0, 0.27, 0.27, 0.035, 0.022, 0.03, [0.98, 0.55, 0.15], 5, 4);
    m.on(HEAD, 0, 0.5, 0.05);   // two feelers with a light at the tip: it shows on the ice at night
    m.both((s) => { m.limb([s * 0.07, 0.52, 0.06], [s * 0.13, 0.76, 0.1], 0.015, 0.012, dark, 4); m.shine(1); m.egg(s * 0.13, 0.78, 0.1, 0.04, 0.04, 0.04, glow, 6, 4); m.shine(0); });
  },
  embernewt(m) {
    const skin = [0.07, 0.055, 0.06], spot = [1, 0.42, 0.06], belly = [0.9, 0.35, 0.08], coat = (n) => (n[1] < -0.5 ? belly : skin);
    m.egg(0, 0.14, 0, 0.13, 0.1, 0.36, coat, 9, 6);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.1, 0.12, z * 0.22); m.limb([x * 0.1, 0.13, z * 0.22], [x * 0.27, 0.14, z * 0.25], 0.045, 0.035, skin, 5); m.limb([x * 0.27, 0.14, z * 0.25], [x * 0.3, 0, z * 0.25 + 0.05], 0.035, 0.03, skin, 5); }
    m.on(TAIL, 0, 0.13, -0.3); m.limb([0, 0.13, -0.28], [0.03, 0.1, -0.62], 0.09, 0.055, skin, 6); m.limb([0.03, 0.1, -0.62], [0.12, 0.07, -0.95], 0.055, 0, skin, 5);
    m.on(HEAD, 0, 0.15, 0.3); m.egg(0, 0.17, 0.42, 0.13, 0.085, 0.16, coat, 8, 6); m.eyes(0.09, 0.24, 0.47, 0.04, 0.8, 0.5);
    m.on(); m.shine(1); for (let k = 0; k < 5; k++) m.both((s) => m.egg(s * 0.065, 0.228 - 0.004 * k * k, 0.2 - k * 0.12, 0.03, 0.015, 0.035, spot, 5, 3)); m.shine(0);   // embers along its back
  },
  pebbletortoise(m) {
    const skin = [0.45, 0.55, 0.3], moss = [0.3, 0.56, 0.2];
    const rock = (n, p) => { const h = sin(p[0] * 9) * sin(p[2] * 8 + 1); return h > 0.3 ? [0.6, 0.52, 0.4] : h < -0.4 ? [0.42, 0.36, 0.3] : [0.52, 0.45, 0.36]; };
    m.egg(0, 0.36, 0, 0.42, 0.3, 0.5, rock, 10, 6);
    m.egg(0, 0.22, 0, 0.38, 0.1, 0.46, [0.75, 0.68, 0.5], 8, 4);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.3, 0.2, z * 0.3); m.limb([x * 0.3, 0.22, z * 0.3], [x * 0.36, 0, z * 0.34], 0.1, 0.085, skin, 6); }
    m.on(TAIL, 0, 0.22, -0.48); m.limb([0, 0.22, -0.46], [0, 0.14, -0.64], 0.05, 0, skin, 5);
    m.on(HEAD, 0, 0.26, 0.42); m.limb([0, 0.26, 0.42], [0, 0.38, 0.66], 0.08, 0.07, skin, 6); m.egg(0, 0.42, 0.74, 0.11, 0.1, 0.14, skin, 8, 6); m.eyes(0.08, 0.47, 0.8, 0.035, 0.8, 0.5);
    m.on(); m.egg(0.08, 0.66, -0.05, 0.16, 0.05, 0.14, moss, 7, 3);                                                       // moss on its back,
    m.limb([0.1, 0.68, -0.05], [0.12, 0.86, -0.04], 0.012, 0.01, moss, 4); m.egg(0.12, 0.88, -0.04, 0.05, 0.02, 0.05, [1, 0.85, 0.2], 6, 3);   // and one flower
  },
  starwhale(m) {
    const blue = [0.07, 0.17, 0.52], belly = [0.62, 0.8, 1], star = [0.7, 0.95, 1], coat = (n) => (n[1] < -0.35 ? belly : blue);
    m.shine(0.07);   // it gives a little light of its own: it shows against the black
    m.egg(0, 0, 0.5, 1.5, 1.35, 4.2, coat, 18, 12);
    m.egg(0, -0.1, 3.6, 1.25, 1.05, 1.6, coat, 12, 8);
    m.on(FLUKE, 0, 0.1, -3.2); m.limb([0, 0.1, -3], [0, 0.2, -5.6], 0.9, 0.3, blue, 8); m.both((s) => m.egg(s * 1.05, 0.2, -6, 1.2, 0.12, 0.6, blue, 8, 4));
    m.both((s) => { m.on(FIN, s * 1.2, -0.5, 2); m.egg(s * 2.1, -0.85, 1.7, 1.3, 0.1, 0.5, blue, 8, 4, 0, s * 0.35); });
    m.on(); m.egg(0, 1.3, -0.6, 0.12, 0.35, 0.6, blue, 6, 4, -0.5);
    m.shine(0); m.eyes(1.2, -0.15, 3.3, 0.14, 1, 0.1);
    m.shine(1);   // the stars along its flanks
    for (let k = 0; k < 22; k++) { const z = 3 - k * 0.3, s = k & 1 ? 1 : -1, y = 0.6 * sin(k * 1.9) + 0.2, x = s * 1.5 * sqrt(max(1 - ((z - 0.5) / 4.2) ** 2 - (y / 1.35) ** 2, 0.02)); m.egg(x, y, z, 0.12, 0.12, 0.12, star, 6, 4); }
    m.shine(0);
    // the small light it is from far (a square the shader turns to the camera)
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) m.D.push(0, 0, 0, 0, 1, 0, star[0], star[1], star[2], x, y, 0, DOT, 0);
  },
};

// ---------------------------------------------------------------- shaders
const uni = (N) => /* glsl */`uniform vec4 uA[${N}]; uniform vec4 uQ[${N}]; uniform vec4 uB[${N}]; uniform vec4 uC[${N}];`;
const VERT = (N) => /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
// uA: the place, counted from the camera, and the scale (0: nobody in this slot); uQ: its turn (the model's axes to
// the game's); uB: step phase, step size, head turn, head nod; uC: seed, pitch, how high it has hopped, 1 for a whale
in vec3 aCol; in vec3 aPiv; in vec3 aPart;   // aPart: the moving part, how much it glows, the slot
${uni(N)}
out vec3 vWp; out vec3 vN; out vec4 vC; out vec3 vQ; flat out vec3 vUp;
vec3 rx(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }
vec3 ry(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x); }
vec3 rz(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x - s * v.y, s * v.x + c * v.y, v.z); }
void main() {
  int i = int(aPart.z + .5); vec4 A = uA[i], Q = uQ[i], B = uB[i], C = uC[i];
  vWp = vec3(0., 0., -1.); vN = vec3(0., 1., 0.); vC = vec4(0.); vQ = vec3(0.); vUp = vec3(0., 1., 0.);
  if (A.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 p = position, n = normal; int k = int(aPart.x + .5);
  if (k == ${DOT}) {
    // a star whale from far: a small light, a few pixels of a screen 540 high; gone once its body shows
    float dc = length(A.xyz), pa = 2. / (projectionMatrix[1][1] * uRes.y) * clamp(min(uRes.x, uRes.y) / 540., 1., 4.);
    float show = 1. - ss(14., 40., 12. * A.w / (dc * pa));
    if (show <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
    vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 w = A.xyz + (X * aPiv.x + Y * aPiv.y) * (dc * pa * 4.5);
    vWp = w; vC = vec4(aCol, show * (.72 + .28 * sin(uTime * 1.2 + C.x * 20.))); vQ = vec3(aPiv.xy, 1.);
    gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
    return;
  }
  if (k > 0) {
    vec3 q = p - aPiv; float sd = sign(aPiv.x);
    if (k == 1) { q = ry(rx(q, B.w), B.z); n = ry(rx(n, B.w), B.z); }
    else if (k == 2 || k == 3) { float a = sin(B.x + (k == 3 ? 3.14159 : 0.)) * B.y; q = rx(q, a); n = rx(n, a); }
    else if (k == 4) { float a = sd * (.12 + .06 * sin(uTime * 1.7 + C.x * 40.) + .5 * B.y * (1. + .5 * sin(B.x * 2.))); q = rz(q, a); n = rz(n, a); }
    else if (k == 5) { float a = .3 * sin(uTime * 2.1 + C.x * 30.) + .25 * B.y * sin(B.x); q = ry(q, a); n = ry(n, a); }
    else if (k == 6) { float a = .3 * sin(uTime * 1.1 + C.x * 30.); q = rx(q, a); n = rx(n, a); }             // a whale's tail: up and down, slowly
    else { float a = sd * (.16 + .16 * sin(uTime * .8 + C.x * 20.)); q = rz(q, a); n = rz(n, a); }            // its fins
    p = aPiv + q;
  }
  p.y *= 1. + .012 * sin(uTime * 2.4 + C.x * 50.);
  p = rx(p, C.y); n = rx(n, C.y);
  vec3 w = A.xyz + qrot(Q, p * A.w + vec3(0., C.z, 0.));
  vWp = w; vN = qrot(Q, n); vUp = qrot(Q, vec3(0., 1., 0.));
  vC = vec4(aCol * (.88 + .24 * C.x), aPart.y);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec3 vWp; in vec3 vN; in vec4 vC; in vec3 vQ; flat in vec3 vUp;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3);
  if (vQ.z > .5) {
    float r = length(clamp(vQ.xy, -1.5, 1.5)); if (r > 1.) discard;
    float f = 1. - r * r;
    fragColor = fin(throughAir(vC.rgb * (2.6 * f * f * sat(vC.a)), rd));
    return;
  }
  vec3 n = normalize(vN), up = normalize(vUp), alb = vC.rgb;
  float day = nearShade(vWp), sh = day * ss(-.25, .2, dot(n, uSun));
  // lit like the toys that stand on these worlds (vehicles.js): the sun, the planet's shine, a soft light from all
  // round, and the light the sunlit ground throws back up under them
  vec3 c = alb * (spaceLight(n, sh) + vec3(.15, .17, .21) * (.75 + .25 * dot(n, up)));
  c += alb * uStone.rgb * (1.1 * day * max(dot(up, uSun), 0.) * (.5 - .5 * dot(n, up)));
  c += SHINE * .08 * pow(sat(1. - dot(n, -rd)), 3.);
  c += alb * (sat(vC.a) * (1.6 + .5 * sin(uTime * 2.)));
  fragColor = fin(throughAir(c, rd));
}`;
const SH_VERT = (N) => /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
${uni(N)}
out vec2 vQ; out float vF; out vec3 vWp;
void main() {
  vec4 A = uA[gl_InstanceID], Q = uQ[gl_InstanceID], C = uC[gl_InstanceID]; float r = uB[gl_InstanceID].y >= 0. ? C.w : 0.;
  vQ = position.xy; vF = 0.; vWp = vec3(0., 0., -1.);
  if (A.w <= 0. || C.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 up = qrot(Q, vec3(0., 1., 0.)), X = qrot(Q, vec3(1., 0., 0.)), Z = qrot(Q, vec3(0., 0., 1.));
  vec3 sl = uSun - up * dot(uSun, up);                                   // the shadow leans away from the sun
  vec3 w = A.xyz + up * .06 + (X * position.x + Z * position.y) * r - sl * (r * .45);
  // under the stars there is still a dark patch under it: it stands on the ground
  vF = mix(.4, 1., nearShade(w) * ss(0., .25, dot(up, uSun))) * ss(160., 90., length(w));
  vWp = w;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;
const SH_FRAG = /* glsl */`
${GLSL_COMMON}${DEPTH_GLSL}${OUT}
in vec2 vQ; in float vF; in vec3 vWp;
void main() {
  float a = ss(1., .3, length(clamp(vQ, -1.5, 1.5))) * .55 * vF; if (a < .004) discard;
  // the ground is ray-traced and its depth is a little off: the shadow is tested as if it lay 35 cm nearer
  float d = max(length(vWp), .5); gl_FragDepth = depthAt(vWp * (1. - min(.35 / d, .2)));
  fragColor = vec4(.01, .012, .02, a);
}`;

// ---------------------------------------------------------------- the module
// worlds: the worlds to land on ({ id, c, r, lat }); L: the layout (the Ring Moon's ring); opt.vehicles: the toys
// parked on the worlds ({ uPos, wd, rail }); opt.keep: [{ u, r }] places of the universe to stay clear of;
// opt.cast, opt.models, opt.cell: another cast than the one above, with several kinds on a world (Fernwood's);
// opt.salt: another draw of who lives where; opt.avoid(n): true where nobody may stand (Fernwood's water);
// opt.herds: [{ id, n0, count }] groups that are always there (n0: which way from their world's middle)
export function createFauna(U, F, worlds, L, opt = {}) {
  const CAST = opt.cast || FAUNA, SHAPES = opt.models || MODELS, CELL = opt.cell || CUBE;
  const V3 = THREE.Vector3, vehicles = opt.vehicles || [], keep = opt.keep || [];
  const h01 = (a, b, c, s) => hashu(a + s * 7919, b, c) / 4294967296;
  const byWorld = {}; CAST.forEach((c, k) => { c.k = k; if (c.world) (byWorld[c.world] ||= []).push(c); });

  // ---- meshes: a copy of its kind's mesh in every slot, the slot's number on each vertex
  const src = CAST.map((c) => { const m = modeller(); SHAPES[c.id](m); return m.D; });
  const pool = []; let nv = 0;
  CAST.forEach((c, k) => { for (let s = 0; s < c.slots; s++) { pool.push({ slot: pool.length, k, c, first: nv }); nv += src[k].length / FL; } });
  const N = pool.length, data = new Float32Array(nv * FM);
  for (const o of pool) { const a = src[o.k]; for (let i = 0, j = o.first * FM; i < a.length; i += FL, j += FM) { for (let q = 0; q < FL; q++) data[j + q] = a[i + q]; data[j + FL] = o.slot; } }
  const ib = new THREE.InterleavedBuffer(data, FM), g = new THREE.BufferGeometry(), at = (n, o) => new THREE.InterleavedBufferAttribute(ib, n, o);
  g.setAttribute('position', at(3, 0)); g.setAttribute('normal', at(3, 3)); g.setAttribute('aCol', at(3, 6)); g.setAttribute('aPiv', at(3, 9)); g.setAttribute('aPart', at(3, 12));
  g.boundingSphere = new THREE.Sphere(new V3(), 1e12);
  const four = () => new Float32Array(N * 4), A = four(), Q = four(), B = four(), C = four();
  for (let i = 0; i < N; i++) Q[i * 4 + 3] = 1;
  const uniforms = { ...U, uA: { value: A }, uQ: { value: Q }, uB: { value: B }, uC: { value: C } };
  const mesh = new THREE.Mesh(g, worldMaterial({ vert: VERT(N), frag: FRAG, uniforms })); mesh.name = 'fauna'; mesh.frustumCulled = false;
  const pq = new THREE.PlaneGeometry(2, 2), sg = new THREE.InstancedBufferGeometry(); sg.index = pq.index; sg.setAttribute('position', pq.attributes.position); sg.instanceCount = N;
  sg.boundingSphere = new THREE.Sphere(new V3(), 1e12);
  const shade = new THREE.Mesh(sg, worldMaterial({ vert: SH_VERT(N), frag: SH_FRAG, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  shade.name = 'fauna shade'; shade.frustumCulled = false; shade.renderOrder = 2;
  const group = new THREE.Group(); group.add(mesh, shade); group.visible = false;

  // ---- the pool
  for (const o of pool) Object.assign(o, { on: false, wd: null, g: null, n: new V3(), h: new V3(0, 0, 1), up: new V3(0, 1, 0), n0: new V3(), t: new V3(), u: new V3(), upG: new V3(0, 1, 0), rel: new V3(),
    R: 0, sp: 0, wait: 0, ph: 0, amp: 0, look: 0, nod: 0, glance: 0, glT: 0, seed: 0, dist: 1e9, lift: 0 });
  const walkers = pool.filter((o) => o.c.world), whales = pool.filter((o) => !o.c.world);
  let live = 0;

  // ---- the ground under a creature: how far from the world's centre, how steep, which way is up
  const AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), t1 = new V3(), t2 = new V3(), a = new V3(), b = new V3(), v = new V3(), f = new V3(), r = new V3();
  const q1 = new V3(), q2 = new V3(), q3 = new V3(), q4 = new V3();   // probe's and fits' own (their callers pass a, b, v)
  const PR = { R: 0, slope: 0, up: new V3() };
  function probe(wd, n, out) {
    const R0 = radiusAt(n.x, n.y, n.z, wd.r, wd.lat), e = 0.9 / R0;
    q1.crossVectors(n, abs(n.y) < 0.9 ? AY : AX).normalize(); q2.crossVectors(n, q1);
    q3.copy(n).addScaledVector(q1, e).normalize(); const g1 = (radiusAt(q3.x, q3.y, q3.z, wd.r, wd.lat) - R0) / 0.9;
    q3.copy(n).addScaledVector(q2, e).normalize(); const g2 = (radiusAt(q3.x, q3.y, q3.z, wd.r, wd.lat) - R0) / 0.9;
    out.R = R0; out.slope = hypot(g1, g2); out.up.copy(n).addScaledVector(q1, -g1).addScaledVector(q2, -g2).normalize();
    return out;
  }
  function fits(wd, n, pr) {
    if (pr.slope > 0.5 || (opt.avoid && opt.avoid(n))) return false;
    const V = wd.lat.volc, sc = byWorld[wd.id] && byWorld[wd.id][0];
    if (sc && sc.shore) {
      // a kind of the lake's shore: only on its beach
      if (!V) return false;
      const ca = n.x * V.mx + n.y * V.my + n.z * V.mz, ra = pr.R * sqrt(max(1 - ca * ca, 0)), Rl = lakeRadius(V);
      if (ca <= 0 || ra < Rl + sc.shore[0] || ra > Rl + sc.shore[1]) return false;
    } else if (V && volcanoR(n.x, n.y, n.z, V) > 0) return false;
    if (wd.lat.riv && onRiver(wd.lat.riv, n.x, n.y, n.z, 3)) return false;
    q3.copy(n).multiplyScalar(pr.R).add(wd.c);   // the place, in the universe
    for (const t of vehicles) {
      if (t.wd !== wd) continue;
      if (t.rail && abs(n.dot(q4.crossVectors(t.rail.n0, t.rail.e1))) * wd.r < 14) return false;
      if (t.uPos && q3.distanceTo(t.uPos) < 16) return false;
    }
    for (const k of keep) if (q3.distanceTo(k.u) < k.r) return false;
    return true;
  }

  // ---- the groups near the duck
  const groups = new Map(), pl = new V3(), pUd = new V3();
  let curW = null, s0 = 1e9, s1 = 1e9, s2 = 1e9, stamp = 0;
  const salt = (wd) => worlds.indexOf(wd) + 1 + (opt.salt || 0);
  // what lives in the cube (i, j, k) of world wd: a group, or null
  function cube(wd, cs, i, j, k) {
    const x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, z = (k + 0.5) * CELL, d = hypot(x, y, z);
    if (d < 1 || abs(d - wd.r) > 2.5 * CELL + 0.02 * wd.r) return null;
    const nx = x / d, ny = y / d, nz = z / d, s = salt(wd);
    let c = null, h = h01(i, j, k, s); for (const e of cs) { if (h < e.share) { c = e; break; } h -= e.share; }   // which kind, if any
    if (!c || abs(d - radiusAt(nx, ny, nz, wd.r, wd.lat)) > CELL * 0.5) return null;
    // the group's middle: somewhere in the cube's patch of ground
    const n0 = new V3(nx, ny, nz); t1.crossVectors(n0, abs(ny) < 0.9 ? AY : AX).normalize(); t2.crossVectors(n0, t1);
    n0.addScaledVector(t1, (h01(i, j, k, s + 31) - 0.5) * 0.6 * CELL / wd.r).addScaledVector(t2, (h01(i, j, k, s + 37) - 0.5) * 0.6 * CELL / wd.r).normalize();
    if (c.shore) {
      // the group's middle goes onto the beach, at its own bearing from the lake's middle, nearer the water than not
      const V = wd.lat.volc; if (!V) return null;
      const ca = n0.x * V.mx + n0.y * V.my + n0.z * V.mz, ra = V.lake * sqrt(max(1 - ca * ca, 0)), Rl = lakeRadius(V);
      if (ca <= 0 || ra < Rl - 110 || ra > Rl + c.shore[1] + 110) return null;
      const u = h01(i, j, k, s + 41), th = Math.asin(min((Rl + c.shore[0] + 4 + (c.shore[1] - c.shore[0] - 8) * u * u) / V.lake, 1));
      t1.set(n0.x - V.mx * ca, n0.y - V.my * ca, n0.z - V.mz * ca).normalize();
      n0.set(V.mx, V.my, V.mz).multiplyScalar(cos(th)).addScaledVector(t1, sin(th)).normalize();
    }
    return { n0, c, count: c.n[0] + floor(h01(i, j, k, s + 11) * (c.n[1] - c.n[0] + 0.999)), seed: h01(i, j, k, s + 23), live: 0, stamp: 0, i, j, k };
  }
  // (first in the list: they have their slots before the groups met by chance)
  const herds = (opt.herds || []).map((h, i) => ({ c: CAST.find((e) => e.id === h.id), n0: h.n0, count: h.count, seed: (0.37 + 0.618 * i) % 1, live: 0, stamp: 0, i, j: 7, k: 3 }));
  function scan(wd, cs) {
    const ci = floor(pl.x / CELL), cj = floor(pl.y / CELL), ck = floor(pl.z / CELL);
    if (ci === s0 && cj === s1 && ck === s2) return;
    s0 = ci; s1 = cj; s2 = ck; stamp++;
    herds.forEach((e, i) => { if (e.c.world !== wd.id) return; e.stamp = stamp; if (!groups.has('herd' + i)) groups.set('herd' + i, e); });
    if (cs[0].single) {
      let e = groups.get('one');
      if (!e) { e = { c: cs[0], n0: new V3(0.36, 0.48, 0.8).normalize(), count: 1, seed: 0.37, live: 0, stamp: 0, i: 0, j: 0, k: 0 }; groups.set('one', e); }
      e.stamp = stamp; return;
    }
    for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const i = ci + di, j = cj + dj, k = ck + dk, key = i + ',' + j + ',' + k; let e = groups.get(key);
      if (e === undefined) { e = cube(wd, cs, i, j, k); groups.set(key, e); }
      if (e) e.stamp = stamp;
    }
    for (const [key, e] of groups) if (!e || e.stamp !== stamp) { if (e && e.live) for (const o of walkers) if (o.on && o.g === e) drop(o); groups.delete(key); }
  }
  function settle(wd, c, e) {
    t1.crossVectors(e.n0, abs(e.n0.y) < 0.9 ? AY : AX).normalize(); t2.crossVectors(e.n0, t1);
    const e1 = f.copy(t1), e2 = r.copy(t2), s = salt(wd);
    let room = 0;
    for (let m = 0; m < e.count; m++) {
      const o = walkers.find((p) => !p.on && p.c === c); if (!o) return;
      const an = TAU * e.seed + 2.4 * m, d = c.r * sqrt(m) * (2.4 + 0.7 * h01(e.i, e.j, e.k, s + 50 + m));
      o.n.copy(e.n0).addScaledVector(e1, cos(an) * d / wd.r).addScaledVector(e2, sin(an) * d / wd.r).normalize();
      probe(wd, o.n, PR); if (!fits(wd, o.n, PR)) continue;
      room++; o.on = true; o.wd = wd; o.g = e; o.R = PR.R; o.up.copy(PR.up); o.n0.copy(o.n); o.t.copy(o.n);
      o.seed = h01(e.i, e.j, e.k, s + 60 + m); const ya = TAU * h01(e.i, e.j, e.k, s + 70 + m);
      t1.crossVectors(o.n, abs(o.n.y) < 0.9 ? AY : AX).normalize(); t2.crossVectors(o.n, t1);
      o.h.copy(t1).multiplyScalar(cos(ya)).addScaledVector(t2, sin(ya));
      o.sp = o.amp = o.look = o.nod = o.glance = o.glT = 0; o.wait = 1 + 5 * o.seed; o.ph = 6 * o.seed; o.dist = 1e9;
      e.live++; live++;
    }
    if (!room) e.bare = true;   // too steep, a rail, the volcano: nobody lives here after all
  }
  function drop(o) { if (!o.on) return; o.on = false; A[o.slot * 4 + 3] = 0; live--; if (o.g) o.g.live--; o.g = null; }
  function clear() { for (const o of walkers) drop(o); groups.clear(); s0 = 1e9; curW = null; }
  const again = clear;   // the ground has changed (Ember's rivers switched on or off): everybody finds a place again

  // ---- a creature's frame: where it wants to go, a step, its head
  const tang = (out, w, n) => out.copy(w).addScaledVector(n, -w.dot(n));   // w, flat on the ground at n
  function move(o, dt, P, pU) {
    const c = o.c, wd = o.wd, big = P.size > 1.5;
    o.u.copy(o.n).multiplyScalar(o.R).add(wd.c);
    v.copy(o.u).sub(pU); const d = v.length(); o.dist = d;                                   // from the duck to it
    tang(a, v, o.n); const dl = a.length(); if (dl > 1e-3) a.multiplyScalar(1 / dl);         // the way that leads away from the duck
    const room = big ? 0.9 * P.size + 6 : c.shy, flee = room > 0 && d < room && (big || (P.speed || 0) > 1.2 || d < c.shy * 0.5);
    const hd = o.n.distanceTo(o.n0) * wd.r, limit = c.roam || (big ? 60 : 26);
    let want = 0, turned = false;
    if (c.still) {
      // it stands on its base: it turns to face the duck that comes near, else another way now and then
      if (d < 16 && dl > 1e-3) { b.copy(a).negate(); turned = true; }
      else {
        if ((o.wait -= dt) < 0) { o.wait = 4 + 9 * Math.random(); const an = Math.random() * TAU; t1.crossVectors(o.n, abs(o.n.y) < 0.9 ? AY : AX).normalize(); t2.crossVectors(o.n, t1); o.t.copy(t1).multiplyScalar(cos(an)).addScaledVector(t2, sin(an)); }
        tang(b, o.t, o.n); if (b.lengthSq() > 1e-6) { b.normalize(); turned = o.h.dot(b) < 0.999; }
      }
    } else if (flee && hd < limit && dl > 1e-3) { want = c.run; b.copy(a); turned = true; o.t.copy(o.n); o.wait = 1.5 + 2 * o.seed; }
    else if (o.wait > 0) o.wait -= dt;
    else {
      tang(b, o.t, o.n); const e = o.t.distanceTo(o.n) * wd.r;
      if (e < 0.4) {
        const an = Math.random() * TAU, rr = (c.roam || (5 + 4 * c.r) * (c.single ? 6 : 1)) * sqrt(Math.random());
        t1.crossVectors(o.n0, abs(o.n0.y) < 0.9 ? AY : AX).normalize(); t2.crossVectors(o.n0, t1);
        o.t.copy(o.n0).addScaledVector(t1, cos(an) * rr / wd.r).addScaledVector(t2, sin(an) * rr / wd.r).normalize(); o.wait = c.fly ? 0 : 1.5 + 6 * Math.random();
      } else { want = c.go * (hd > limit * 0.6 ? 1.6 : 1); b.normalize(); turned = true; }
    }
    o.sp = damp(o.sp, want, want > o.sp ? 4 : 6, dt);
    if (turned) {
      // turn towards b, a little each frame (straight back: start round by the right)
      if (o.h.dot(b) < -0.98) o.h.addScaledVector(t1.crossVectors(o.n, o.h), 0.2);
      o.h.lerp(b, 1 - Math.exp(-dt * (want > 3 ? 7 : 3)));
    }
    tang(o.h, o.h, o.n); if (o.h.lengthSq() < 1e-8) o.h.crossVectors(o.n, abs(o.n.y) < 0.9 ? AY : AX); o.h.normalize();
    // a step; out of the duck's way when it comes too close
    let step = o.sp * dt; b.copy(o.h);
    if (!big && !c.still && !c.fly && d < c.r + 0.55 && dl > 1e-3) { const push = min(c.r + 0.55 - d, 6 * dt); b.multiplyScalar(step).addScaledVector(a, push); step = b.length(); if (step > 1e-6) b.multiplyScalar(1 / step); }
    if (step > 1e-5) {
      a.copy(o.n).addScaledVector(b, step / wd.r).normalize(); probe(wd, a, PR);
      if (fits(wd, a, PR)) { o.n.copy(a); o.R = PR.R; o.up.copy(PR.up); } else { o.sp = 0; o.t.copy(o.n0); o.wait = 0.8; }
    }
    o.amp = damp(o.amp, sstep(0.05, 0.7 * c.go, o.sp), 8, dt); o.ph += dt * c.step / c.size * o.sp;
    // the head: towards the duck when it is close, else a glance here and there
    let t = o.glance, nod = 0;
    if (d < 20 && d > 0.5) {
      tang(a, v, o.n).negate(); const an = atan2(a.dot(b.crossVectors(o.n, o.h)), a.dot(o.h));
      t = abs(an) < 2.4 ? clamp(an, -c.turn, c.turn) : 0;
      nod = clamp((c.tall * c.size + (c.fly || 0) + v.dot(o.n)) / max(d, 3), -0.5, 0.3);
    } else if ((o.glT -= dt) < 0) { o.glT = 1 + 3 * Math.random(); o.glance = (Math.random() - 0.5) * 1.6 * c.turn; }
    o.look = damp(o.look, t, 4, dt); o.nod = damp(o.nod, nod, 4, dt);
  }

  const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion();
  // write a slot: the creature at o.u (the universe), standing along o.up, facing o.h; scale; its pose
  function put(o, camU, scale, ph, leg, look, nod, pitch, hop, mark) {
    const i = o.slot * 4;
    F.dirToGame(o.rel.copy(o.u).sub(camU));
    f.copy(o.h).addScaledVector(o.up, -o.h.dot(o.up)).normalize(); r.crossVectors(o.up, f);
    qt.setFromRotationMatrix(m4.makeBasis(r, o.up, f)); if (F.turned) qt.premultiply(F.q);
    F.dirToGame(o.upG.copy(o.up));
    A[i] = o.rel.x; A[i + 1] = o.rel.y; A[i + 2] = o.rel.z; A[i + 3] = scale;
    Q[i] = qt.x; Q[i + 1] = qt.y; Q[i + 2] = qt.z; Q[i + 3] = qt.w;
    B[i] = ph; B[i + 1] = leg; B[i + 2] = look; B[i + 3] = nod;
    C[i] = o.seed; C[i + 1] = pitch; C[i + 2] = hop; C[i + 3] = mark;
    o.lift = hop;
  }
  function pose(o, camU) {
    const c = o.c, st = sin(o.ph), size = c.size * (0.9 + 0.2 * o.seed) * sstep(c.far, c.far * 0.88, o.dist);
    // (a flyer: its height, and a slow rise and fall)
    const up = c.fly ? c.fly * (0.85 + 0.3 * o.seed) + 0.12 * c.size * sin(o.ph * (c.step > 5 ? 0.09 : 0.7) + 9 * o.seed) : (c.hop || 0) * abs(st) * o.amp;
    // (mark: the radius of its shadow; a whale has none)
    put(o, camU, size, o.ph, c.leg * o.amp, o.look, o.nod, c.hop ? -0.3 * cos(o.ph) * st * o.amp : 0, up, 1.75 * c.r * size / c.size);
  }

  // ---- the star whales: slow circles, far from any ground
  const ring = L.ring, snow = worlds.find((w) => w.id === 'snow');
  const lanes = [
    { c: L.moon.c.clone().addScaledVector(ring.u, ring.r1 + 14 * KM).addScaledVector(ring.n, 7 * KM), nrm: ring.n.clone().addScaledVector(ring.u, 0.35).normalize(), R: 3000, w: 14 / 3000, a0: 0.8 },
    { c: snow.c.clone().addScaledVector(v.copy(snow.c).multiplyScalar(-1).normalize(), snow.r + 34 * KM).addScaledVector(AY, 9 * KM), nrm: new V3(0.25, 1, 0.1).normalize(), R: 3600, w: -13 / 3600, a0: 2.3 },
  ];
  for (const ln of lanes) { ln.e1 = new V3().crossVectors(ln.nrm, abs(ln.nrm.y) < 0.9 ? AY : AX).normalize(); ln.e2 = new V3().crossVectors(ln.nrm, ln.e1); }
  whales.forEach((o, i) => { o.lane = lanes[i % lanes.length]; o.seed = 0.3 + 0.4 * i; o.off = new V3(); });
  function whaleAt(o, time) {
    const ln = o.lane, an = ln.a0 + ln.w * time, cs = cos(an), sn = sin(an);
    o.u.copy(ln.c).addScaledVector(ln.e1, cs * ln.R).addScaledVector(ln.e2, sn * ln.R).addScaledVector(ln.nrm, 60 * sin(time * 0.11 + o.seed * 9));
    o.h.copy(ln.e1).multiplyScalar(-sn).addScaledVector(ln.e2, cs).multiplyScalar(ln.w < 0 ? -1 : 1).addScaledVector(ln.nrm, 0.08 * cos(time * 0.11 + o.seed * 9)).normalize();
    // it banks a little into its turn
    o.up.copy(ln.nrm).addScaledVector(a.copy(ln.c).sub(o.u).normalize(), 0.18).normalize();
  }

  const wf = new V3(), wr = new V3(), wq = new V3();
  function makeRoom(o, q, m) {
    wf.copy(o.h).addScaledVector(o.up, -o.h.dot(o.up)).normalize(); wr.crossVectors(o.up, wf);
    const S = o.c.size, d = wq.copy(q).sub(o.u).addScaledVector(wf, 0.7 * S);
    let s = hypot(d.dot(wr) / (2 * S + m), d.dot(o.up) / (1.7 * S + m), d.dot(wf) / (6 * S + m));
    if (s >= 1) return;
    if (s < 0.05) { d.copy(o.up).multiplyScalar(-0.05 * (1.7 * S + m)); s = 0.05; }   // right in its middle: it rises
    const k = 1 / s - 1; o.u.addScaledVector(d, -k); o.off.addScaledVector(d, -k);
  }

  // ---- what the game reads
  const near = [], pa = new V3(), pb = new V3();
  // is the line from the camera to point p (the universe) clear of world wd's ground?
  function clearSight(wd, camU, p) {
    for (let k = 1; k <= 5; k++) {
      q1.copy(camU).lerp(p, k / 6).sub(wd.c); const d = q1.length(); if (d < 1) return false;
      if (radiusAt(q1.x / d, q1.y / d, q1.z / d, wd.r, wd.lat) > d + 0.2) return false;
    }
    return true;
  }
  let lastCamU = new V3(), nearW = null;
  // the creatures standing well in a picture, as the game's creatures.inView gives them: in front, inside the frame,
  // at least 6 % of its height tall, and not behind the ground
  const camUp = new V3();
  function inView(camera, W, H) {
    const out = []; if (!group.visible) return out;
    camUp.setFromMatrixColumn(camera.matrixWorld, 1);
    for (const o of pool) {
      if (!o.on || A[o.slot * 4 + 3] <= 0) continue;
      const s = A[o.slot * 4 + 3], tall = o.c.tall * s, whale = !o.c.world;
      if (whale) { pa.copy(camera.position).add(o.rel).addScaledVector(camUp, -tall / 2); pb.copy(pa).addScaledVector(camUp, tall); }
      else { pa.copy(camera.position).add(o.rel).addScaledVector(o.upG, o.lift); pb.copy(pa).addScaledVector(o.upG, tall); }
      if (o.rel.length() > (whale ? 2500 : 140)) continue;
      pa.project(camera); pb.project(camera);
      if (pa.z > 1 || pb.z > 1 || pa.z < -1) continue;
      const px = (pa.x + pb.x) * 0.25 * W + 0.5 * W, y0 = (0.5 - pa.y * 0.5) * H, y1 = (0.5 - pb.y * 0.5) * H, ph = abs(y0 - y1);
      if (ph < H * 0.06 || px < W * 0.03 || px > W * 0.97 || (whale ? (y0 + y1) / 2 < 0 || (y0 + y1) / 2 > H : min(y0, y1) < 0 || max(y0, y1) > H * 1.02)) continue;
      const wd = whale ? nearW : o.wd;
      if (wd && !clearSight(wd, lastCamU, v.copy(o.u).addScaledVector(o.up, whale ? 0 : tall * 0.6))) continue;
      out.push({ c: o.c, px, py: (y0 + y1) / 2, ph });
    }
    return out;
  }
  // seen: near enough, in the picture, nothing in between
  function watch(camera, camU) {
    near.length = 0;
    for (const o of pool) {
      if (!o.on || A[o.slot * 4 + 3] <= 0 || o.dist > o.c.seen || near.includes(o.c.id)) continue;
      const hi = o.c.world ? 0.6 * o.c.tall * o.c.size + (o.c.fly ? o.lift : 0) : 0;
      pa.copy(camera.position).add(o.rel).addScaledVector(o.upG, hi);
      v.copy(pa).applyMatrix4(camera.matrixWorldInverse); if (v.z > -0.5) continue;
      v.applyMatrix4(camera.projectionMatrix); if (abs(v.x) > 0.85 || abs(v.y) > 0.85) continue;
      const wd = o.c.world ? o.wd : nearW;
      if (wd && !clearSight(wd, camU, a.copy(o.u).addScaledVector(o.up, hi))) continue;
      near.push(o.c.id);
    }
  }

  let seenT = 0, warm = false;
  // nw: the world nearest the camera, nd: how far its ground is (m); time: the game's clock (s)
  function update(dt, camera, camU, pU, P, nw, nd, time) {
    lastCamU.copy(camU); nearW = nd < 20000 ? nw : null;
    // the walkers: on the world under the duck, when it is low over it and not racing past
    const cs = nw && nd < 900 ? byWorld[nw.id] : null, wd = cs ? nw : null;
    if (wd !== curW) { clear(); curW = wd; }
    if (wd) {
      pl.copy(pU).sub(wd.c); scan(wd, cs);
      if ((P.speed || 0) < 260) for (const e of groups.values()) if (e && !e.live && !e.bare && pUd.copy(e.n0).multiplyScalar(e.R || (e.R = radiusAt(e.n0.x, e.n0.y, e.n0.z, wd.r, wd.lat))).distanceTo(pl) < e.c.far) settle(wd, e.c, e);   // (from the ground there: on a rise 200 m high the ball's own radius was out of reach)
      for (const o of walkers) {
        if (!o.on) continue;
        move(o, dt, P, pU);
        if (o.dist > o.c.far + 40) { drop(o); continue; }
        pose(o, camU);
      }
    }
    // the whales
    let any = live > 0;
    for (const o of whales) {
      whaleAt(o, time);
      o.off.multiplyScalar(Math.exp(-dt * 0.5)); o.u.add(o.off);   // (it drifts back to its lane in a few seconds)
      makeRoom(o, pU, 3 + 1.2 * (P.size || 1)); makeRoom(o, camU, 3);
      o.dist = o.u.distanceTo(pU);
      const dc = o.u.distanceTo(camU), far = o.c.far;
      o.on = dc < far;
      if (o.on) { put(o, camU, o.c.size * sstep(far, far * 0.8, dc), 0, 0, 0, 0, 0.05 * sin(time * 0.4 + o.seed * 7), 0, 0); any = true; } else A[o.slot * 4 + 3] = 0;
    }
    group.visible = any || warm; warm = false;
    if (!any) { near.length = 0; return; }
    if ((seenT -= dt) < 0) { seenT = 0.3; watch(camera, camU); }
  }

  // for the tests: the nearest group of a kind to point fromU of the universe: { u: its place on the ground, n: how
  // many, dist }, a whale's place, or null within 14 cubes
  function nearest(id, fromU, time = 0) {
    const c = CAST.find((e) => e.id === id); if (!c) return null;
    if (!c.world) { const o = whales[0]; if (o.u.lengthSq() === 0) whaleAt(o, time); return { u: o.u.clone(), n: 1, dist: fromU ? o.u.distanceTo(fromU) : 0 }; }   // (where it is now)
    const wd = worlds.find((w) => w.id === c.world), p = (fromU ? fromU.clone() : wd.c.clone().multiplyScalar(-1).normalize().multiplyScalar(wd.r).add(wd.c)).sub(wd.c);
    if (c.single) { const n0 = new V3(0.36, 0.48, 0.8).normalize(); return { u: n0.clone().multiplyScalar(radiusAt(n0.x, n0.y, n0.z, wd.r, wd.lat)).add(wd.c), n: 1, dist: 0 }; }
    p.setLength(radiusAt(p.x / p.length(), p.y / p.length(), p.z / p.length(), wd.r, wd.lat));
    const ci = floor(p.x / CELL), cj = floor(p.y / CELL), ck = floor(p.z / CELL); let best = null;
    for (let ringN = 0; ringN <= 14 && !(best && best.dist < (ringN - 1) * CELL); ringN++) for (let dk = -ringN; dk <= ringN; dk++) for (let dj = -ringN; dj <= ringN; dj++) for (let di = -ringN; di <= ringN; di++) {
      if (max(abs(di), abs(dj), abs(dk)) !== ringN) continue;
      const e = cube(wd, byWorld[wd.id], ci + di, cj + dj, ck + dk); if (!e || e.c !== c) continue;
      const u = e.n0.clone().multiplyScalar(radiusAt(e.n0.x, e.n0.y, e.n0.z, wd.r, wd.lat)), d = u.distanceTo(p);
      if (!best || d < best.dist) best = { u: u.add(wd.c), n: e.count, dist: d };
    }
    return best;
  }

  const list = CAST.map(({ id, name, rarity, how, icon }) => ({ id, name, rarity, how, icon }));
  for (const c of CAST) c.entry = list.find((e) => e.id === c.id);
  return {
    again, group, mesh, shade, update, nearest, pool,
    // the first frame draws it once, so that its shaders are built behind the loading screen
    warm() { warm = true; group.visible = true; },
    tris: nv / 3,
    // what the game reads (space.fauna): the kinds, those seen this frame, those standing well in a picture
    api: { list, near, inView: (camera, W, H) => inView(camera, W, H).map((e) => ({ c: e.c.entry, px: e.px, py: e.py, ph: e.ph })), nearest, get live() { return live; }, get tris() { return nv / 3; }, pool },
  };
}
