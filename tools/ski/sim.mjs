// Runs of the ski physics without a browser, by robot skiers of different skill: to set the medal times and to check
// that a careful run makes bronze and only a good one makes gold.  node tools/ski/sim.mjs
import { terrain, O, chooseOrigin } from '../../src/world/terrain.js';
import { COURSE, toCourse, fromCourse } from '../../src/version/ski_course.js';
import { LAYOUT, bumps, onKicker, GATE_HALF, FINISH_S, READY } from '../../src/version/ski_layout.js';
import { newSkier, stepSkier } from '../../src/version/ski_phys.js';
chooseOrigin();
const STAND = 0.585, cs = [0, 0], bo = [0, 0, 0], xz = [0, 0];
function ground(x, z, o) { o[0] = terrain(x, z); o[1] = O[1]; o[2] = O[2]; toCourse(x, z, cs); bumps(cs[0], cs[1], bo); o[0] += bo[0]; o[1] += bo[1] * COURSE.ux - bo[2] * COURSE.uz; o[2] += bo[1] * COURSE.uz + bo[2] * COURSE.ux; return o; }
const kick = (x, z) => { toCourse(x, z, cs); return onKicker(cs[0], cs[1]); };
const solids = [...LAYOUT.trees, ...LAYOUT.rocks, ...LAYOUT.edge];
const hit = (x, z, above) => { for (const o of solids) { const ex = x - o.x, ez = z - o.z, rr = o.r + 0.5; if (ex * ex + ez * ez < rr * rr && above < o.h) return o; } return null; };
const W = { ground, kick, hit, stand: STAND };
const yawDown = Math.atan2(COURSE.ux, -COURSE.uz);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// skill: look (m ahead the bot aims), tuck (when it tucks), gain, pop (does it pop the kickers), plough above (m/s)
export function run(bot, dt = 1 / 60, log = false) {
  fromCourse(READY.s, READY.t, xz); const g = [0, 0, 0]; ground(xz[0], xz[1], g);
  const K = newSkier(xz[0], g[0] + STAND, xz[1], yawDown);
  let t = 0, clock = null, next = 0, pen = 0, bonus = 0, crashes = 0, maxV = 0, missed = 0;
  for (let i = 0; i < 60 * 240; i++) {
    toCourse(K.x, K.z, cs); const s = cs[0], tt = cs[1];
    // aim: the point on the racing line `look` metres ahead, aimed a little inside the gate
    const gate = LAYOUT.gates[next];
    let aimS, aimT;
    if (gate && gate.s - s < bot.look) { aimS = gate.s + 4; aimT = gate.t * bot.inside; }
    else if (gate) { aimS = gate.s; aimT = gate.t * bot.inside; }
    else { aimS = FINISH_S + 20; aimT = 0; }
    if (gate && s > gate.s - 6) { const g2 = LAYOUT.gates[next + 1]; if (g2) { aimS = g2.s; aimT = g2.t * bot.inside; } }
    fromCourse(aimS, aimT, xz);
    const want = Math.atan2(xz[0] - K.x, -(xz[1] - K.z)), err = wrap(want - K.yaw), v = Math.hypot(K.vx, K.vz);
    const I = { x: Math.max(-1, Math.min(1, err * bot.gain)), y: 0, boost: 0, jump: 0, back: 0 };
    if (v < 7) I.y = 1;
    if (!K.grounded && !bot.airSteer) I.x = 0;
    if (Math.abs(err) < bot.tuck && v > 7) I.boost = 1;
    if (v > bot.plough) I.y = -1;
    const kk = onKicker(s, tt); if (bot.pop && kk && kk.toLip < 0.3 * v && kk.toLip > 0.2) I.jump = 1;
    const was = s;
    stepSkier(K, I, dt, W); t += dt; maxV = Math.max(maxV, v);
    toCourse(K.x, K.z, cs);
    if (clock === null && was < 0 && cs[0] >= 0) clock = 0;
    if (clock !== null) clock += dt;
    while (next < LAYOUT.gates.length && cs[0] >= LAYOUT.gates[next].s) { if (Math.abs(cs[1] - LAYOUT.gates[next].t) > GATE_HALF) { pen += 3; missed++; } next++; }
    for (const e of K.ev) { if (e === 'crash') crashes++; if (e === 'bigair') bonus += 1; if (log) console.log(t.toFixed(2), e, cs[0].toFixed(1), v.toFixed(1)); }
    K.ev.length = 0;
    if (cs[0] >= FINISH_S) return { time: +(clock + pen - bonus).toFixed(2), raw: +clock.toFixed(2), missed, crashes, bonus, maxKmh: Math.round(maxV * 3.6) };
    if (Math.abs(cs[1]) > 90) return { out: true, s: cs[0] };
  }
  return { timeout: true, s: cs[0] };
}
const bots = {
  cautious: { look: 30, inside: 1, gain: 3, tuck: 0, plough: 14, pop: false },
  steady: { look: 30, inside: 1, gain: 3, tuck: 0, plough: 20, pop: false },
  good: { look: 26, inside: 0.95, gain: 3, tuck: 0.08, plough: 99, pop: false },
  expert: { look: 22, inside: 0.9, gain: 2.5, tuck: 0.14, plough: 99, pop: true },
  reckless: { look: 15, inside: 0.9, gain: 4, tuck: 0.5, plough: 99, pop: true, airSteer: true },
  straight: { look: 999, inside: 0, gain: 2, tuck: 9, plough: 99, pop: false },
};
if ((process.argv[1] || '').endsWith('sim.mjs')) for (const [n, b] of Object.entries(bots)) console.log(n.padEnd(9), JSON.stringify(run(b, 1 / 60, process.argv.includes(n))));
