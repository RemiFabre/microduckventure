// ============================================================================
// Ski Run: what stands on the piste, the same for every player (one fixed seed): the gates, the trees and rocks to
// dodge, a mogul field, two kickers; and the bumps' height for the skis (moguls and kickers are part of the ground the
// skis ride, not of the terrain).
//   LAYOUT.gates    [{ s, t }]            the gate's middle; pass within GATE_HALF of it
//   LAYOUT.trees    [{ s, t, x, z, r, h }] r: what the skis hit, h: how high (a jump clears only low things)
//   LAYOUT.rocks    the same
//   LAYOUT.moguls   [{ s, t, x, z, R, H }]
//   LAYOUT.kickers  [{ s, t, len, wid, lip }]  the ramp rises from s - len to its lip at s
//   bumps(s, t, o)  height added at (s, t), with its slopes along s and t: o = [h, dh/ds, dh/dt]
// No three.js here: the tests run it in Node.
// ============================================================================
import { COURSE, fromCourse } from './ski_course.js';

export const GATE_HALF = 3.3;          // half a gate's width (the poles stand at +-3.5)
export const START_S = 0, FINISH_S = COURSE.L - 20;
export const RACK = { s: -26, t: -11 }, HUT = { s: -34, t: -20 }, READY = { s: -9, t: 0 };

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function build() {
  const R = rng(20261231), W = COURSE.W, L = COURSE.L;
  const gates = [], N = 16, s0 = 60, s1 = FINISH_S - 45;
  for (let i = 0; i < N; i++) {
    const s = s0 + (s1 - s0) * i / (N - 1), side = i % 2 ? -1 : 1;
    gates.push({ s, t: side * (4.5 + 4.5 * R()) });
  }
  // the racing line: straight between gate middles (and from the start and to the finish)
  const line = [{ s: 0, t: 0 }, ...gates, { s: FINISH_S, t: 0 }];
  const lineT = (s) => { for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1]; if (s >= a.s && s <= b.s) return a.t + (b.t - a.t) * (s - a.s) / (b.s - a.s); } return 0; };
  const kickers = [];
  for (const gi of [4, 9]) { const a = gates[gi], b = gates[gi + 1], s = (a.s + b.s) / 2 + 2; kickers.push({ s, t: lineT(s), len: 8, wid: 6, lip: 1.1, exp: 1.8 }); }
  const moguls = [], mS0 = (gates[7].s + gates[8].s) / 2 - 6, mS1 = mS0 + 66;
  for (let s = mS0, row = 0; s < mS1; s += 6.2, row++) for (let t = -W + 3 + (row % 2) * 3; t < W - 3; t += 6) {
    const ms = s + (R() - 0.5) * 1.6, mt = t + (R() - 0.5) * 1.6;
    moguls.push({ s: ms, t: mt, R: 2.5 + 0.4 * R(), H: 0.62 + 0.25 * R() });
  }
  const trees = [], rocks = [];
  const clear = (s, t, r) => {
    if (s < 35 || s > FINISH_S - 25) return false;
    if (Math.abs(t - lineT(s)) < 3.6 + r) return false;                     // the racing line stays open (just)
    for (const g of gates) if (Math.abs(s - g.s) < 9 && Math.abs(t - g.t) < 8) return false;
    for (const k of kickers) if (s > k.s - k.len - 12 && s < k.s + 34 && Math.abs(t - k.t) < k.wid / 2 + 6) return false;
    if (s > mS0 - 3 && s < mS1 + 3) return false;
    for (const o of trees.concat(rocks)) if (Math.hypot(s - o.s, t - o.t) < 6) return false;
    return true;
  };
  for (let i = 0, n = 0; i < 400 && n < 24; i++) { const s = 35 + R() * (FINISH_S - 60), t = (R() * 2 - 1) * (W - 2), r = 0.95; if (clear(s, t, r)) { trees.push({ s, t, r, h: 7 + 3 * R() }); n++; } }
  for (let i = 0, n = 0; i < 400 && n < 20; i++) { const s = 35 + R() * (FINISH_S - 60), t = (R() * 2 - 1) * (W - 2), sc = 0.7 + 0.8 * R(); if (clear(s, t, sc)) { rocks.push({ s, t, r: 1.05 * sc, h: 1.1 * sc, sc }); n++; } }
  // the woods along both sides of the piste (the skis hit these too)
  const edge = [];
  for (let s = -40; s < L + 70; s += 7) for (const side of [-1, 1]) for (let k = 0; k < 2; k++) {
    if (R() < 0.35) continue;
    const t = side * (W + 3 + k * 9 + R() * 7);
    if (s < -10 && side < 0 && t > -W - 14) continue;          // the hut's side stays open
    edge.push({ s: s + R() * 5, t, r: 0.95, h: 7 + 4 * R() });
  }
  const xz = [0, 0];
  for (const o of [...trees, ...rocks, ...edge, ...moguls]) { fromCourse(o.s, o.t, xz); o.x = xz[0]; o.z = xz[1]; }
  return { gates, kickers, moguls, trees, rocks, edge, line, lineT, mogulS: [mS0, mS1] };
}
export const LAYOUT = build();

// the bumps' height at (s, t): moguls (a cosine dome) and kickers (a ramp rising to its lip, then a sheer drop)
export function bumps(s, t, o = [0, 0, 0]) {
  o[0] = o[1] = o[2] = 0;
  const [m0, m1] = LAYOUT.mogulS;
  if (s > m0 - 4 && s < m1 + 4) for (const m of LAYOUT.moguls) {
    const ds = s - m.s, dt = t - m.t, d2 = ds * ds + dt * dt; if (d2 >= m.R * m.R) continue;
    const d = Math.sqrt(d2), a = Math.PI * d / (2 * m.R), c = Math.cos(a), h = m.H * c * c;
    const dh = d > 1e-6 ? -m.H * 2 * c * Math.sin(a) * Math.PI / (2 * m.R) / d : 0;
    o[0] += h; o[1] += dh * ds; o[2] += dh * dt;
  }
  for (const k of LAYOUT.kickers) {
    const u = (s - (k.s - k.len)) / k.len, w = Math.abs(t - k.t) / (k.wid / 2);
    if (u <= 0 || u > 1 || w >= 1) continue;
    const side = w < 0.8 ? 1 : 1 - (w - 0.8) / 0.2;             // the ramp's sides round off
    const h = k.lip * Math.pow(u, k.exp);
    o[0] += h * side; o[1] += k.lip * k.exp * Math.pow(u, k.exp - 1) / k.len * side;
    if (w >= 0.8) o[2] += -h / 0.2 / (k.wid / 2) * Math.sign(t - k.t);
  }
  return o;
}
// which kicker's ramp the point is on, and how far before its lip (metres); null off the ramps
export function onKicker(s, t) {
  for (const k of LAYOUT.kickers) { const u = (s - (k.s - k.len)) / k.len; if (u > 0 && u <= 1 && Math.abs(t - k.t) < k.wid / 2) return { k, toLip: k.s - s }; }
  return null;
}
