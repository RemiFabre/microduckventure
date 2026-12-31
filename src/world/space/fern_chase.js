// ============================================================================
// What the T-rex of Fernwood has in mind (numbers only: fern_scene.js draws it, fern_finds.js gives it its voice). It
// walks its round; when the duck comes near it roars and runs after it, snaps its jaws at it, and after a while gives up
// with a snort and goes back to its round. All of it is for show: nothing here ever touches the duck.
//
// Places are in metres on the clearing's plane, as in fern_places.js: d, s; a heading h looks along (cos h, sin h).
//   step(dt, X): X.duck, X.cam: [d, s]; X.near: metres to the duck; X.prey: may it be chased now?; X.still: it is
//   calling; X.trees: [d, s, r]...
//   mood: 0 its round, 1 it has seen the duck, 2 it runs after it, 3 it gives up, 4 on the way back to its round
// ============================================================================
import { damp, clamp } from '../../core/math.js';
import { REX } from './fern_places.js';

const { sin, cos, abs, min, max, hypot, atan2, PI } = Math;
// (on foot the duck walks at 6.2 m/s and runs at 10, 13 and 16: from the second gear on it gets away)
const SEES = 25, LOSES = 75, RUN = 12.2, TIRED = 10;
const NOTICE = 1.2, SULK = 2.8, REST = 14, ROAM = 190, WALK = 2.3, BACK = 3.6, BITE = 1.25, SNAP = 0.5;
const wrap = (a) => atan2(sin(a), cos(a)), st = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

export function createChase() {
  // lunge, rear, gape, sulk: 0..1, what the picture shows of a bite and of a sulk
  const o = { mood: 0, t: 0, a: 2.2, off: 0, d: 0, s: 0, h: 0, go: 0, rest: 0, solid: true, escaped: false, side: 1, bite: 0, wait: 0, seen: 0, bites: 0, snorts: 0,
    lunge: 0, rear: 0, gape: 0, sulk: 0 };
  let ld = 0, ls = 0, vd = 0, vs = 0, known = false;
  const mood = (m) => { o.mood = m; o.t = 0; };
  const onRound = () => { const R = REX.R + o.off; o.d = REX.d + R * cos(o.a); o.s = REX.s + R * sin(o.a); };
  const turnTo = (h, rate, dt) => { o.h = wrap(o.h + clamp(wrap(h - o.h), -rate * dt, rate * dt)); };
  onRound(); o.h = o.a + PI / 2;
  // round the trunks, and never through the eye that looks at it
  function round(d, s, r, dt) {
    const x = o.d - d, y = o.s - s, l = hypot(x, y); if (l >= r || l < 1e-3) return;
    const k = min(1, 9 * dt) * (r - l) / l; o.d += (x - 0.6 * y * o.side) * k; o.s += (y + 0.6 * x * o.side) * k;
  }
  function step(dt, X) {
    const [D, S] = X.duck, ed = D - o.d, es = S - o.s, far = hypot(ed, es), to = atan2(es, ed);
    // how fast the duck goes (a jump of the duck to another place does not count)
    if (known && dt > 0 && hypot(D - ld, S - ls) < 20) { vd = damp(vd, (D - ld) / dt, 6, dt); vs = damp(vs, (S - ls) / dt, 6, dt); } else vd = vs = 0;
    ld = D; ls = S; known = true; o.t += dt; o.rest = max(0, o.rest - dt);
    if ((o.mood === 0 || o.mood === 4) && X.prey && X.near < SEES && !o.rest) { mood(1); o.seen++; o.solid = false; }
    if (o.mood === 1) { o.go = damp(o.go, 0, 5, dt); turnTo(to, 2.4, dt); if (o.t > NOTICE) { mood(2); o.wait = 0.4; } }
    else if (o.mood === 2) {
      // where it wants to be: a bite away from the duck, beside the line from the duck to the eye, never on it
      const back = atan2(X.cam[1] - S, X.cam[0] - D), me = wrap(to + PI - back), pace = hypot(vd, vs), v = min(1, pace / 6), least = 1.2 - 0.56 * v;
      if (abs(me) > 0.3 && abs(me) < 2.6) o.side = me < 0 ? -1 : 1;
      const at = back + (abs(me) < least ? o.side * least : me), R = 4.3 + 1.06 * (1 - clamp((max(abs(me), least) - 0.64) / 0.56, 0, 1));
      const td = D + R * cos(at) - o.d, ts = S + R * sin(at) - o.s, left = hypot(td, ts), want = min(RUN, left * 4 + pace);
      // it looks where it runs; close to the duck, more and more at the duck
      const k = (1 - st(4, 9, left)) * (1 - 0.6 * v), run = left > 0.5 ? atan2(ts, td) : to; turnTo(run + wrap(to - run) * k, 3.2, dt);
      o.go = damp(o.go, want, want > o.go ? 2.4 : 7, dt);
      const m = left > 0.01 ? min(o.go * max(left > 6 ? 0.15 : 0.6, cos(wrap(atan2(ts, td) - o.h))) * dt, left) / left : 0; o.d += td * m; o.s += ts * m;
      round(X.cam[0], X.cam[1], 2.6, dt); for (const q of X.trees) round(q[0], q[1], q[2] + 1.9, dt);
      o.wait -= dt; if (far < 7 && o.wait < 0 && !o.bite) { o.bite = BITE; o.wait = 1.9; }
      if (o.t > TIRED || X.near > LOSES || !X.prey || hypot(o.d - REX.d, o.s - REX.s) > ROAM) { o.escaped = X.prey && X.near > 30; o.rest = REST; o.snorts++; mood(3); }
    } else if (o.mood === 3) { o.go = damp(o.go, 0, 4, dt); o.d += o.go * cos(o.h) * dt; o.s += o.go * sin(o.h) * dt; if (o.t > SULK) mood(4); }
    else if (o.mood === 4) {
      // back to the nearest point of its round, a little ahead of it; it waits if the duck is in the way
      const x = o.d - REX.d, y = o.s - REX.s, l = hypot(x, y), a = atan2(y, x), b = a + 0.3, block = X.prey && far < 8 && abs(wrap(to - o.h)) < 1.2;
      turnTo(atan2(REX.s + REX.R * sin(b) - o.s, REX.d + REX.R * cos(b) - o.d), 1, dt); o.go = damp(o.go, block ? 0 : BACK, 2, dt);
      o.d += o.go * cos(o.h) * dt; o.s += o.go * sin(o.h) * dt; for (const q of X.trees) round(q[0], q[1], q[2] + 1.9, dt);
      if (abs(l - REX.R) < 3 && abs(wrap(a + PI / 2 - o.h)) < 0.7) { o.a = a; o.off = hypot(o.d - REX.d, o.s - REX.s) - REX.R; mood(0); }
    } else {
      // its round. To whoever is not to be chased it stops and says hello; after a chase it only waits for the way to be free
      const stop = X.still || X.near < (X.prey ? 8 : 24); o.go = damp(o.go, stop ? 0 : WALK, 2, dt); o.a += o.go * dt / REX.R; o.off = damp(o.off, 0, 0.8, dt); onRound(); turnTo(o.a + PI / 2, 1, dt);
    }
    if (o.mood !== 1 && o.mood !== 2 && far > 7) o.solid = true;   // (what the duck can walk into: never while it runs after the duck)
    const was = o.bite > 0 ? BITE - o.bite : BITE; o.bite = max(0, o.bite - dt); const e = o.bite > 0 ? BITE - o.bite : BITE; if (was < SNAP && e >= SNAP) o.bites++;
    o.lunge = st(0.2, 0.5, e) * (1 - st(0.65, BITE, e)); o.rear = st(0, 0.2, e) * (1 - st(0.2, 0.45, e)); o.gape = e < SNAP ? st(0, 0.3, e) : max(0, 1 - (e - SNAP) / 0.06);
    o.sulk = o.mood === 3 ? st(0, 0.5, o.t) * (1 - st(SULK - 0.8, SULK, o.t)) : 0;
    return o;
  }
  return { o, step };
}
