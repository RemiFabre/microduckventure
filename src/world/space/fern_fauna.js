// ============================================================================
// The creatures of Fernwood: the cast and the models. fauna.js moves and draws them (its cast is described there); the
// slots add up to its own 26, so that both share the same shader programs. fly: how high it stays in the air (m).
// They look along +z. Nobody here hunts anybody: they graze, potter about and make room for the duck.
// ============================================================================
import { FERN } from './fern_world.js';

const { sin, abs } = Math, HEAD = 1, LEG_A = 2, LEG_B = 3, ARM = 4, TAIL = 5;
const kind = (id, name, rarity, how, o, icon) => ({ id, name, rarity, how, world: FERN, leg: 0.4, shy: 0, turn: 0.6, ...o, far: 113, icon });   // (far: where their cubes, 100 m wide, end)
export const FERN_CAST = [
  kind('thimbletail', 'Thimbletail', 'common', 'Tiny, quick and always in company, among the ferns of Fernwood',
    { slots: 5, share: 0.18, n: [3, 5], size: 1, r: 0.35, far: 130, go: 1.7, run: 7, step: 5.5, leg: 0.65, shy: 5, turn: 1, tall: 0.85, seen: 28 },
    'M3 13c4 0 5-2 8-2 2 0 3-1 3.500-4 .3-2 2-2.500 3.500-2 1.500.4 2.500 1.500 3 2.500l-3.500.5c0 4-1.500 7-5 7.500M10.500 15.500 9.500 20h2M13.500 15 14.500 20h2M18 6.500v.01'),
  kind('hootcrest', 'Hootcrest', 'common', 'A duck-billed grazer. It takes the duck for family',
    { slots: 5, share: 0.14, n: [2, 4], size: 1.6, r: 1.3, far: 170, go: 1, run: 2.8, step: 1.9, leg: 0.42, tall: 2.1, seen: 45 },
    'M2.500 15c4-.5 5-4 9-4 2.500 0 3.500-1.500 4-4L12 4c3-.8 6 0 6.500 2.500L22 8c-1 1.500-2.500 1.500-4 1.200-.5 4-2 6.300-4.500 6.800M9 15.500V20.500M14 15.500v5M17.500 7v.01'),
  kind('bramblehorn', 'Bramblehorn', 'uncommon', 'Three blunt horns and a frill like a flower. Mostly it naps on its feet',
    { slots: 2, share: 0.1, n: [1, 2], size: 1.9, r: 1.9, far: 180, go: 0.7, run: 1.8, step: 1.7, leg: 0.35, turn: 0.45, tall: 1.7, seen: 50 },
    'M12 21c-3 0-4-2.500-4-5l-3.500-3C3 9 6 4 12 4s9 5 7.500 9L16 16c0 2.500-1 5-4 5zM9 12 7 7M15 12l2-5M12 16l0-3M9.800 14.500v.01M14.200 14.500v.01'),
  kind('sailplate', 'Sailplate', 'uncommon', 'Warms the plates on its back in the sun',
    { slots: 2, share: 0.1, n: [1, 1], size: 1.9, r: 1.8, far: 180, go: 0.6, run: 1.6, step: 1.8, leg: 0.35, tall: 1.8, seen: 50 },
    'M2 16c3 0 4-5 10-5s6 4 9.500 5c-1 1.500-3 1.500-4.500 1.500H8C5.500 17.500 3.500 17 2 16zM6.500 12.500 7 8l3 3M10 10.500 12 5l2.500 5.500M14.500 11 17.500 8l0 5M8 17.500v3M16 17.500v3'),
  kind('knobtail', 'Knobtail', 'uncommon', 'A walking boulder with a wagging tail',
    { slots: 2, share: 0.09, n: [1, 1], size: 1.7, r: 1.6, far: 160, go: 0.6, run: 1.5, step: 2.4, leg: 0.35, tall: 1.05, seen: 45 },
    'M5.500 16c0-4 3-6.500 7-6.500s7 2.500 7 6.500zM19.500 14c1.500-.5 3 0 3 1.200s-1.500 1.300-3 .8M5.500 15 3 13.500M1.500 12.500a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0M8.500 16v3.500M16.500 16v3.500M10 12.500v.01M13 11.800v.01M16 12.500v.01'),
  kind('ferndart', 'Giant dragonfly', 'common', 'As long as the duck, and humming, just over the ferns',
    { slots: 4, share: 0.12, n: [1, 3], size: 1.2, r: 0.4, far: 130, go: 3.4, run: 6, step: 11, leg: 0.75, shy: 3, turn: 0.4, tall: 0.5, seen: 28, fly: 2.6, roam: 16 },
    'M12 5v15M10.500 4a1.500 1.500 0 1 0 3 0a1.500 1.500 0 1 0-3 0M12 8C8 4.500 3.500 5 2.500 7s4 3.500 9.500 2.500M12 8c4-3.500 8.500-3 9.500-1s-4 3.500-9.500 2.500M12 11c-4 0-7 1.500-7 3.500s4 1 7-2M12 11c4 0 7 1.500 7 3.500s-4 1-7-2'),
  kind('kitelizard', 'Kite lizard', 'uncommon', 'Glides in slow rings over the treetops. Look up',
    { slots: 2, share: 0.09, n: [1, 2], size: 2.2, r: 0.8, far: 260, go: 6, run: 8, step: 0.9, leg: 0.8, turn: 0.4, tall: 0.9, seen: 75, fly: 19, roam: 45 },
    'M12 10 2 6.500C5 7 7 11 9 14.500L12 13l3 1.500C17 11 19 7 22 6.500zM12 10V7l3.500-3.500L13 5l-3-1.500L12 7M12 13v5'),
  kind('goldcrown', 'Goldcrown', 'rare', 'Its round golden brow catches the sun. There are very few',
    { slots: 1, share: 0.035, n: [1, 1], size: 1.5, r: 0.8, far: 170, go: 1.2, run: 5, step: 2.8, leg: 0.5, shy: 6, turn: 0.9, tall: 1.5, seen: 40 },
    'M12 3c4 0 6 2.500 6 6h2v2.500l-3.500 1C16 16 14 18 11 18s-5-2-5-5V9c0-3.500 2-6 6-6zM6.500 9h11.500M14.500 11.500v.01M7.500 6.500l-2-1M9.500 4.500 8.500 3'),
  kind('glowfrill', 'Glowfrill', 'rare', 'Shy and small. Its frill shines like a lantern',
    { slots: 1, share: 0.035, n: [1, 1], size: 1.25, r: 0.6, far: 170, go: 1.2, run: 5.5, step: 4, leg: 0.55, shy: 7, turn: 0.8, tall: 1, seen: 36 },
    'M12 20c-2.500 0-3.500-2-3.500-4.500S10 11 12 11s3.500 2 3.500 4.500S14.500 20 12 20zM8.500 15 3 16M8.700 12.500 4 9M10.500 11 9 4.500M13.500 11 15 4.500M15.300 12.500 20 9M15.500 15l5.500 1M10.700 15v.01M13.300 15v.01'),
  kind('firstfluff', 'First fluff', 'rare', 'The very first ball of fur, no bigger than a fern bud',
    { slots: 2, share: 0.04, n: [1, 2], size: 0.9, r: 0.3, far: 130, go: 1.4, run: 6, step: 7, leg: 0.6, hop: 0.16, shy: 5, turn: 0.9, tall: 0.5, seen: 24 },
    'M5 15a7 5.500 0 1 0 14 0a7 5.500 0 1 0-14 0M7 10.500a2 2 0 1 1 3-1.500M17 10.500a2 2 0 1 0-3-1.500M9.500 14v.01M14.500 14v.01M12 16.500v.01M12 16.500 6.500 18M12 16.500l5.500 1.500'),
];
// who is always at home near the clearing, so that a visit meets somebody at once: id, how many, where (metres from the
// start towards the volcano, and to the right of it), the radius of their glade among the ferns (0: they fly)
export const HERDS = [
  ['thimbletail', 4, 17, -5, 5], ['hootcrest', 3, 36, -9, 8], ['bramblehorn', 1, 53, 7, 6], ['ferndart', 2, 22, -11, 0],
  ['sailplate', 1, 8, -50, 7], ['knobtail', 1, 78, -7, 6], ['kitelizard', 1, 100, -22, 0], ['hootcrest', 1, -14, -112, 8], ['bramblehorn', 1, 135, 12, 7], ['knobtail', 1, -4, 48, 6],
];
// the long-neck is there from the start, always near the clearing: it has its own file, and a card in the list like the others
export const LONGNECK = { id: 'longneck', name: 'Long-neck', rarity: 'uncommon', how: 'Browses near the clearing of Fernwood. Walk up to it and hop on', world: FERN,
  icon: 'M20 4.500c-1.500-1.500-4-1-4 1.500 0 4-.5 5-3.500 5S6 12 4.500 15.500L2 18l4-.5c4 1 7 1 10 0 2.500-2 3-5 2.800-10L22 7zM7.500 17.500V21M10 18v3M13.500 18v3M16 17.500V21M18.500 5.500v.01' };

export const FERN_MODELS = {
  thimbletail(m) {
    const c = [0.92, 0.5, 0.12], dark = [0.42, 0.16, 0.06], belly = [0.98, 0.86, 0.6], coat = (n, p) => (n[1] < -0.4 ? belly : sin(p[2] * 26) > 0.55 && p[1] > 0.4 ? dark : c);
    m.egg(0, 0.46, 0, 0.12, 0.13, 0.24, coat, 9, 7, -0.15);
    m.both((s) => { m.on(s < 0 ? LEG_A : LEG_B, s * 0.08, 0.42, -0.02); m.limb([s * 0.09, 0.44, 0], [s * 0.1, 0.22, 0.07], 0.06, 0.035, c, 5); m.limb([s * 0.1, 0.22, 0.07], [s * 0.1, 0.02, -0.02], 0.03, 0.022, dark, 4); m.egg(s * 0.1, 0.02, 0.05, 0.035, 0.02, 0.08, dark, 5, 3); });
    m.both((s) => { m.on(ARM, s * 0.09, 0.48, 0.16); m.limb([s * 0.09, 0.48, 0.17], [s * 0.1, 0.38, 0.26], 0.022, 0.012, c, 4); });
    m.on(TAIL, 0, 0.47, -0.2); m.limb([0, 0.47, -0.16], [0, 0.5, -0.5], 0.075, 0.035, c, 6); m.limb([0, 0.5, -0.5], [0, 0.58, -0.85], 0.035, 0, dark, 5);
    m.on(HEAD, 0, 0.52, 0.2); m.limb([0, 0.5, 0.17], [0, 0.72, 0.3], 0.07, 0.05, c, 6); m.egg(0, 0.76, 0.35, 0.075, 0.07, 0.11, coat, 8, 6); m.egg(0, 0.735, 0.46, 0.045, 0.035, 0.07, belly, 6, 4); m.eyes(0.055, 0.79, 0.38, 0.032, 0.7, 0.6);
    for (let k = 0; k < 3; k++) m.limb([0, 0.82, 0.31 - k * 0.03], [0, 0.93 - 0.02 * k, 0.24 - k * 0.05], 0.014, 0, [0.1, 0.6, 0.6], 3);
  },
  hootcrest(m) {
    const c = [0.36, 0.62, 0.3], dark = [0.16, 0.36, 0.2], belly = [0.9, 0.85, 0.6], bill = [0.98, 0.62, 0.1], coat = (n, p) => (n[1] < -0.35 ? belly : sin(p[2] * 9) > 0.6 && n[1] > 0.1 ? dark : c);
    m.egg(0, 0.95, -0.05, 0.33, 0.36, 0.68, coat, 11, 8, -0.12);
    m.both((s) => { m.on(s < 0 ? LEG_A : LEG_B, s * 0.22, 0.85, -0.28); m.egg(s * 0.24, 0.78, -0.28, 0.14, 0.26, 0.2, c, 7, 5); m.limb([s * 0.25, 0.65, -0.28], [s * 0.25, 0.05, -0.3], 0.1, 0.08, c, 6); m.egg(s * 0.25, 0.05, -0.23, 0.11, 0.05, 0.16, dark, 6, 4);
      m.on(s < 0 ? LEG_B : LEG_A, s * 0.2, 0.8, 0.36); m.limb([s * 0.2, 0.85, 0.36], [s * 0.22, 0.04, 0.42], 0.09, 0.06, c, 6); m.egg(s * 0.22, 0.04, 0.46, 0.08, 0.04, 0.1, dark, 5, 3); });
    m.on(TAIL, 0, 0.95, -0.6); m.limb([0, 0.95, -0.5], [0, 0.85, -1.1], 0.24, 0.13, coat, 7); m.limb([0, 0.85, -1.1], [0, 0.9, -1.75], 0.13, 0, c, 6);
    m.on(HEAD, 0, 1.1, 0.5); m.limb([0, 1.05, 0.45], [0, 1.5, 0.85], 0.21, 0.13, c, 7); m.egg(0, 1.58, 0.95, 0.15, 0.15, 0.22, c, 8, 6); m.egg(0, 1.52, 1.22, 0.15, 0.05, 0.17, bill, 8, 4);
    m.limb([0, 1.68, 0.92], [0, 1.95, 0.55], 0.09, 0.05, [0.9, 0.3, 0.2], 6); m.egg(0, 1.96, 0.54, 0.06, 0.06, 0.07, [0.9, 0.3, 0.2], 6, 4); m.eyes(0.12, 1.64, 1.02, 0.05, 0.8, 0.5);
  },
  bramblehorn(m) {
    const c = [0.66, 0.36, 0.26], dark = [0.4, 0.2, 0.16], belly = [0.9, 0.74, 0.55], horn = [0.96, 0.9, 0.74], pink = [0.98, 0.5, 0.45], coat = (n, p) => (n[1] < -0.35 ? belly : sin(p[0] * 9) * sin(p[2] * 8) > 0.45 ? dark : c);
    m.egg(0, 0.82, -0.15, 0.5, 0.46, 0.82, coat, 12, 8);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.34, 0.7, z * 0.45 - 0.15); m.limb([x * 0.34, 0.75, z * 0.45 - 0.15], [x * 0.36, 0, z * 0.45 - 0.12], 0.17, 0.14, c, 7); }
    m.on(TAIL, 0, 0.8, -0.9); m.limb([0, 0.8, -0.8], [0, 0.45, -1.45], 0.24, 0, c, 6);
    m.on(HEAD, 0, 0.9, 0.55);
    m.egg(0, 1.22, 0.62, 0.62, 0.6, 0.09, (n, p) => (abs(p[0]) + abs(p[1] - 1.2) > 0.62 ? pink : n[2] > 0 ? belly : c), 14, 6, -0.35);   // the frill
    for (let k = 0; k < 7; k++) { const a = -1.35 + k * 0.45; m.egg(0.6 * sin(a), 1.24 + 0.58 * Math.cos(a), 0.48, 0.075, 0.075, 0.06, horn, 5, 4); }
    m.egg(0, 0.88, 0.92, 0.3, 0.29, 0.4, c, 10, 7); m.egg(0, 0.76, 1.27, 0.14, 0.16, 0.15, horn, 7, 5);
    m.both((s) => { m.limb([s * 0.16, 1.1, 0.95], [s * 0.24, 1.42, 1.25], 0.07, 0.04, horn, 6); m.egg(s * 0.24, 1.42, 1.25, 0.042, 0.042, 0.042, horn, 5, 4); });
    m.limb([0, 1.02, 1.18], [0, 1.2, 1.3], 0.07, 0.045, horn, 6); m.egg(0, 1.2, 1.3, 0.047, 0.047, 0.047, horn, 5, 4); m.eyes(0.26, 0.98, 1.06, 0.06, 0.85, 0.5);
  },
  sailplate(m) {
    const c = [0.24, 0.5, 0.52], belly = [0.86, 0.86, 0.66], plate = [0.98, 0.56, 0.16], edge = [0.8, 0.22, 0.14], coat = (n) => (n[1] < -0.35 ? belly : c);
    m.egg(0, 0.85, 0, 0.4, 0.46, 0.85, coat, 11, 8, 0.1);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.28, 0.65, z * 0.45); m.limb([x * 0.28, 0.72, z * 0.45], [x * 0.3, 0, z * 0.45], 0.16, 0.12, c, 7); }
    m.on();   // two rows of plates, the tallest in the middle
    for (let k = 0; k < 7; k++) { const z = 0.68 - k * 0.24, h = 0.22 + 0.34 * sin((k + 0.8) / 7.6 * Math.PI), y = 0.88 + 0.4 * Math.sqrt(Math.max(0.05, 1 - (z / 0.9) ** 2)); m.egg((k & 1 ? 1 : -1) * 0.09, y + h * 0.75, z, 0.035, h, 0.17, (n, p) => (p[1] > y + h * 1.15 ? edge : plate), 6, 5); }
    m.on(TAIL, 0, 0.85, -0.75); m.limb([0, 0.85, -0.7], [0, 0.65, -1.3], 0.26, 0.12, c, 7); m.limb([0, 0.65, -1.3], [0, 0.72, -1.85], 0.12, 0.03, c, 6);
    for (const z of [-1.0, -1.25]) m.egg(0, 0.98 + (z + 1) * 0.4, z, 0.03, 0.14, 0.09, plate, 5, 4);
    m.on(HEAD, 0, 0.75, 0.75); m.limb([0, 0.75, 0.7], [0, 0.6, 1.1], 0.2, 0.13, c, 7); m.egg(0, 0.58, 1.22, 0.13, 0.13, 0.22, c, 8, 6); m.egg(0, 0.53, 1.4, 0.09, 0.07, 0.09, belly, 6, 4); m.eyes(0.1, 0.65, 1.28, 0.045, 0.85, 0.5);
  },
  knobtail(m) {
    const c = [0.52, 0.45, 0.32], shell = [0.4, 0.33, 0.24], knob = [0.86, 0.74, 0.5], moss = [0.3, 0.5, 0.16];
    m.egg(0, 0.52, 0, 0.56, 0.36, 0.76, (n) => (n[1] > 0.75 ? moss : n[1] > -0.1 ? shell : c), 12, 7);
    for (let i = -1; i <= 1; i++) for (let k = 0; k < 5; k++) { const x = i * 0.3, z = 0.5 - k * 0.25, y = 0.52 + 0.36 * Math.sqrt(Math.max(0, 1 - (x / 0.56) ** 2 - (z / 0.76) ** 2)); m.egg(x, y, z, 0.065, 0.06, 0.065, knob, 6, 4); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.4, 0.4, z * 0.42); m.limb([x * 0.4, 0.42, z * 0.42], [x * 0.46, 0, z * 0.45], 0.14, 0.12, c, 6); }
    m.on(TAIL, 0, 0.5, -0.7); m.limb([0, 0.5, -0.65], [0, 0.46, -1.35], 0.17, 0.07, c, 6); m.egg(0, 0.47, -1.48, 0.21, 0.14, 0.18, knob, 8, 5);
    m.on(HEAD, 0, 0.52, 0.68); m.egg(0, 0.5, 0.9, 0.21, 0.18, 0.26, c, 9, 6); m.egg(0, 0.44, 1.1, 0.13, 0.09, 0.09, knob, 6, 4); m.both((s) => m.egg(s * 0.19, 0.62, 0.78, 0.07, 0.06, 0.08, knob, 5, 4)); m.eyes(0.15, 0.57, 1.02, 0.05, 0.75, 0.6);
  },
  ferndart(m) {
    const c = [0.05, 0.62, 0.68], dark = [0.04, 0.16, 0.3], wing = [0.72, 0.93, 0.95], eye = [0.9, 0.24, 0.1];
    m.egg(0, 0.25, 0.1, 0.1, 0.1, 0.17, c, 8, 6); for (let k = 0; k < 6; k++) m.egg(0, 0.25 - 0.006 * k * k, -0.12 - k * 0.15, 0.052 - 0.004 * k, 0.05 - 0.004 * k, 0.085, k & 1 ? dark : c, 6, 4);
    m.both((s) => { m.on(ARM, s * 0.07, 0.31, 0.12); m.egg(s * 0.5, 0.31, 0.18, 0.44, 0.012, 0.085, wing, 8, 4); m.on(ARM, s * 0.07, 0.3, 0); m.egg(s * 0.45, 0.3, -0.06, 0.4, 0.012, 0.1, wing, 8, 4); });
    m.on(HEAD, 0, 0.26, 0.26); m.egg(0, 0.26, 0.31, 0.07, 0.065, 0.06, dark, 6, 4); m.both((s) => m.egg(s * 0.055, 0.29, 0.33, 0.055, 0.06, 0.06, eye, 7, 5));
  },
  kitelizard(m) {
    const c = [0.86, 0.36, 0.24], wing = [0.98, 0.74, 0.34], belly = [0.98, 0.9, 0.74], beak = [0.98, 0.8, 0.2], coat = (n) => (n[1] < -0.3 ? belly : c);
    m.egg(0, 0.4, 0, 0.13, 0.12, 0.32, coat, 8, 6);
    m.both((s) => {   // a sail in three flat lobes along the long finger
      m.on(ARM, s * 0.1, 0.44, 0.1); m.limb([s * 0.08, 0.44, 0.16], [s * 0.75, 0.5, 0.3], 0.04, 0.03, c, 5); m.limb([s * 0.75, 0.5, 0.3], [s * 1.75, 0.46, -0.2], 0.03, 0.01, c, 4);
      m.egg(s * 0.42, 0.455, -0.02, 0.4, 0.014, 0.3, wing, 9, 4); m.egg(s * 0.9, 0.475, 0.05, 0.42, 0.013, 0.2, wing, 9, 4); m.egg(s * 1.35, 0.465, -0.04, 0.36, 0.011, 0.11, wing, 8, 4);
    });
    m.on(TAIL, 0, 0.4, -0.3); m.limb([0, 0.4, -0.26], [0, 0.4, -0.8], 0.04, 0.012, c, 5); m.egg(0, 0.4, -0.86, 0.1, 0.012, 0.09, wing, 5, 3);
    m.on(HEAD, 0, 0.44, 0.28); m.limb([0, 0.43, 0.24], [0, 0.55, 0.48], 0.07, 0.055, c, 6); m.egg(0, 0.58, 0.55, 0.085, 0.08, 0.12, c, 7, 5); m.limb([0, 0.56, 0.62], [0, 0.5, 1.0], 0.055, 0, beak, 5); m.limb([0, 0.63, 0.5], [0, 0.82, 0.16], 0.045, 0.012, beak, 5); m.eyes(0.065, 0.61, 0.6, 0.03, 0.85, 0.5);
  },
  goldcrown(m) {
    const c = [0.4, 0.24, 0.5], belly = [0.88, 0.76, 0.86], gold = [1, 0.7, 0.1], coat = (n) => (n[2] > 0.35 && n[1] < 0.4 ? belly : c);
    m.egg(0, 0.72, 0, 0.21, 0.27, 0.36, coat, 9, 7, -0.35);
    m.both((s) => { m.on(s < 0 ? LEG_A : LEG_B, s * 0.15, 0.62, -0.04); m.egg(s * 0.17, 0.56, -0.02, 0.09, 0.19, 0.14, c, 7, 5); m.limb([s * 0.17, 0.44, 0.03], [s * 0.18, 0.04, -0.02], 0.055, 0.045, c, 5); m.egg(s * 0.18, 0.035, 0.05, 0.065, 0.035, 0.13, gold, 6, 3); });
    m.both((s) => { m.on(ARM, s * 0.17, 0.82, 0.2); m.limb([s * 0.17, 0.82, 0.21], [s * 0.18, 0.64, 0.34], 0.035, 0.022, c, 5); });
    m.on(TAIL, 0, 0.65, -0.28); m.limb([0, 0.66, -0.22], [0, 0.6, -0.7], 0.14, 0.06, c, 6); m.limb([0, 0.6, -0.7], [0, 0.66, -1.1], 0.06, 0, c, 5);
    m.on(HEAD, 0, 0.95, 0.2); m.limb([0, 0.9, 0.17], [0, 1.14, 0.3], 0.11, 0.09, c, 6); m.egg(0, 1.2, 0.36, 0.14, 0.12, 0.19, coat, 8, 6);
    m.shine(0.22); m.egg(0, 1.31, 0.31, 0.155, 0.14, 0.16, gold, 10, 7); for (let k = 0; k < 7; k++) { const a = -2.1 + k * 0.7; m.egg(0.155 * sin(a), 1.25, 0.31 - 0.16 * Math.cos(a), 0.03, 0.03, 0.03, gold, 5, 3); }
    m.shine(0); m.eyes(0.11, 1.21, 0.46, 0.04, 0.8, 0.55);
  },
  glowfrill(m) {
    const c = [0.12, 0.2, 0.34], belly = [0.6, 0.8, 0.85], glow = [0.25, 1, 0.75], glow2 = [0.4, 0.7, 1], coat = (n) => (n[1] < -0.4 ? belly : c);
    m.egg(0, 0.34, 0, 0.16, 0.15, 0.32, coat, 9, 6);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.12, 0.3, z * 0.19); m.limb([x * 0.12, 0.32, z * 0.19], [x * 0.17, 0, z * 0.21], 0.05, 0.035, c, 5); }
    m.on(TAIL, 0, 0.34, -0.28); m.limb([0, 0.34, -0.24], [0, 0.36, -0.95], 0.08, 0.02, c, 6); m.shine(0.9); m.egg(0, 0.37, -0.99, 0.05, 0.05, 0.07, glow, 6, 4);
    m.on(HEAD, 0, 0.42, 0.28); for (let k = 0; k < 9; k++) { const a = -1.9 + k * 0.475; m.limb([0.07 * sin(a), 0.52 + 0.07 * Math.cos(a), 0.34], [0.4 * sin(a), 0.54 + 0.38 * Math.cos(a), 0.24], 0.055, 0.03, k & 1 ? glow2 : glow, 4); m.egg(0.4 * sin(a), 0.54 + 0.38 * Math.cos(a), 0.24, 0.05, 0.05, 0.03, k & 1 ? glow2 : glow, 6, 4); }
    m.shine(0); m.limb([0, 0.38, 0.24], [0, 0.5, 0.38], 0.1, 0.09, c, 6); m.egg(0, 0.52, 0.45, 0.12, 0.11, 0.15, coat, 8, 6); m.eyes(0.085, 0.57, 0.53, 0.042, 0.7, 0.6);
  },
  firstfluff(m) {
    const c = [0.56, 0.36, 0.2], cream = [0.96, 0.86, 0.68], pink = [0.96, 0.6, 0.58];
    m.egg(0, 0.19, 0, 0.16, 0.15, 0.21, (n) => (n[1] < -0.35 ? cream : c), 9, 7); for (let k = 0; k < 6; k++) m.egg(0.11 * sin(k * 1.05), 0.27, 0.1 * Math.cos(k * 1.05) - 0.05, 0.06, 0.05, 0.06, c, 5, 4);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { m.on(x * z > 0 ? LEG_A : LEG_B, x * 0.08, 0.1, z * 0.1); m.egg(x * 0.09, 0.03, z * 0.11 + 0.02, 0.035, 0.03, 0.055, pink, 5, 3); }
    m.on(TAIL, 0, 0.18, -0.18); m.limb([0, 0.18, -0.18], [0.02, 0.22, -0.42], 0.02, 0.012, pink, 4); m.egg(0.02, 0.23, -0.45, 0.04, 0.04, 0.05, c, 5, 4);
    m.on(HEAD, 0, 0.24, 0.14); m.egg(0, 0.27, 0.21, 0.115, 0.105, 0.13, c, 8, 6); m.egg(0, 0.235, 0.33, 0.045, 0.035, 0.05, cream, 6, 4); m.egg(0, 0.25, 0.385, 0.018, 0.016, 0.015, pink, 5, 3); m.both((s) => m.egg(s * 0.085, 0.375, 0.17, 0.05, 0.055, 0.02, (n) => (n[2] > 0 ? pink : c), 7, 4)); m.eyes(0.065, 0.3, 0.3, 0.03, 0.55, 0.8, false);
  },
};
