// Frame times on the piste, the version against the official game at the very same place and camera (WebKit, the
// phone profile, one short run each). In the version the duck skis down the mogul field; in main it stands there.
//   node tools/ski/bench.mjs <ski build> <main build>
import { webkit } from '../check/silent.mjs';
const [ski, main] = process.argv.slice(2);
const CRS = { ax: 6612, az: 25068.2, ux: 0.965926, uz: -0.258819 };
const PH = (s) => { const x = Math.min(1, Math.max(0, s / 700)); return 341.4 - 123.1 * (x - 0.6 * Math.sin(2 * Math.PI * x) / (2 * Math.PI)); };
const b = await webkit.launch({ headless: true });
const res = {};
for (const [name, f] of [['main', main], ['ski', ski], ['main2', main], ['ski2', ski]]) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.goto('file://' + f + '?noguide');
  await p.waitForFunction(() => window.DV && /\b[mg]\b/.test(document.body.className), null, { timeout: 90000 });
  await p.click('#go'); await p.waitForTimeout(2500);
  const s0 = 330, x = CRS.ax + CRS.ux * s0, z = CRS.az + CRS.uz * s0, y = PH(s0);
  await p.evaluate(([x, y, z, CRS]) => { const D = window.DV; D.time(14, true);
    if (D.ski) D.ski.toStart('moguls'); else { D.player.place(x, z); D.P.yaw = Math.atan2(CRS.ux, -CRS.uz); D.P.cam.yaw = D.P.yaw; } }, [x, y, z, CRS]);
  await p.waitForTimeout(1500);
  const ft = await p.evaluate(() => new Promise((ok) => { const a = []; let last = performance.now(); const f = (t) => { a.push(t - last); last = t; if (a.length < 330) requestAnimationFrame(f); else ok(a.slice(30)); }; requestAnimationFrame(f); }));
  ft.sort((a, b) => a - b); const q = (k) => +ft[Math.floor(k * (ft.length - 1))].toFixed(1);
  res[name] = { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
  console.log(name, JSON.stringify(res[name]));
  await ctx.close();
}
await b.close();
