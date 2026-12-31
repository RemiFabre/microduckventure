// The rings along the space guide's trail (G2) and the rocket's build-up, in one short run:
//   1. climbing on the jetpack from 17.5 km past 18 km: the guide's trail of rings is laid towards its world;
//   2. the rings never steer: flown straight through the first ring with no key turned, the heading is unchanged;
//   3. below 17 km the trail is taken away;
//   4. the rocket near the ground: Shift held from a hover, the speed after 1, 2, 4 and 6 s (it builds up, no jump).
//   node tools/guide_rings_test.mjs <out prefix> [file]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/grings', file = 'dist/next.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.goto('file://' + path.resolve(file) + '?play&q=0&start=jet&duck=plain&fps=60');
await page.waitForFunction(() => window.DV && DV.go && document.body.classList.contains('g'), null, { timeout: 90000 });
await page.waitForTimeout(800);
const R = { errs };
const gt = () => page.evaluate(() => { const t = DV.rings.trails[DV.rings.trails.length - 1], f = t.f, a = (DV.rings.data || DV.rings.mesh.geometry.attributes.iA.data.array), o = t.i * 20 * 12;
  const g = DV.space.guide;
  return { on: t.on, built: t.built, id: t.id, n: f.n, step: Math.round(f.step), left: t.left, first: [a[o], a[o + 1], a[o + 2]].map(Math.round), rad: Math.round(a[o + 3]),
    guide: g && g.id, guideKm: g ? Math.round(g.dist / 1000) : null, y: Math.round(DV.P.pos.y), star: DV.rings.trails[DV.rings.trails.length - 2].built, total: DV.rings.total }; });
// the story done (no trail to the star: one trail of big rings at a time), the duck small
R.story = await page.evaluate(() => { const s = DV.save; s.got = { palms: 1, boat: 1, wings: 1, jet: 1, giant: 1, home: 1, reactor: 1 }; DV.quest.load(s.got);
  if (DV.P.size > 1.5) DV.toggleSize(); return { size: DV.P.size }; });
await page.waitForTimeout(400);
// 1. climb through 18 km
await page.evaluate(() => { const P = DV.P; DV.player.place(P.pos.x, P.pos.z, 17500); DV.player.setMode('jet'); P.pitch = 1.2; P.vel.set(0, 400, 0); });
await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(3500); await page.keyboard.up('ShiftLeft');
R.laid = await gt();
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}_1_laid.png` });
// 2. fly through the first ring, aimed at it, no steering
if (R.laid.built) {
  R.thread = await page.evaluate(async () => {
    const P = DV.P, t = DV.rings.trails[DV.rings.trails.length - 1], a = (DV.rings.data || DV.rings.mesh.geometry.attributes.iA.data.array), o = t.i * 20 * 12, V3 = P.pos.constructor;
    const c = new V3(a[o], a[o + 1], a[o + 2]), f = new V3(a[o + 4], a[o + 5], a[o + 6]);
    const s = c.clone().addScaledVector(f, -1500); DV.player.place(s.x, s.z, s.y); DV.player.setMode('jet');
    P.yaw = Math.atan2(f.x, -f.z); P.pitch = Math.asin(Math.max(-1, Math.min(1, f.y))); P.vel.copy(f).multiplyScalar(300);
    const y0 = P.yaw, p0 = P.pitch, tot0 = DV.rings.total;
    return { y0, p0, tot0 };
  });
  await page.evaluate(() => { DV.P.hover = false; });
  await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(6000); await page.keyboard.up('ShiftLeft'); // (Shift: faster, never turns)
  Object.assign(R.thread, await page.evaluate(() => ({ y1: DV.P.yaw, p1: DV.P.pitch, tot1: DV.rings.total })));
  R.thread.turned = +Math.abs(R.thread.y1 - R.thread.y0).toFixed(4); R.thread.pitched = +Math.abs(R.thread.p1 - R.thread.p0).toFixed(4); R.thread.threaded = R.thread.tot1 - R.thread.tot0;
  R.afterThread = await gt();
  await page.screenshot({ path: `${out}_2_thread.png` });
}
// 3. back under 17 km
await page.evaluate(() => { const P = DV.P; DV.player.place(P.pos.x, P.pos.z, 9000); P.vel.set(0, 0, 0); });
await page.waitForTimeout(800);
R.under = await gt();
// 4. the rocket's build-up near the ground
await page.evaluate(() => { const P = DV.P; DV.player.place(P.pos.x, P.pos.z, 600); DV.player.setMode('jet'); P.pitch = 0; P.vel.set(0, 0, 0); P.revJ = 0; });
await page.waitForTimeout(700);
R.rocket = [];
await page.keyboard.down('ShiftLeft');
const t0 = Date.now();
for (const t of [1, 2, 4, 6]) { await page.waitForTimeout(Math.max(0, t * 1000 - (Date.now() - t0))); R.rocket.push(await page.evaluate((t) => ({ t, kmh: Math.round(DV.P.vel.length() * 3.6), y: Math.round(DV.P.pos.y), mode: DV.P.mode }), t)); }
await page.keyboard.up('ShiftLeft');
console.log(JSON.stringify(R));
await browser.close();
