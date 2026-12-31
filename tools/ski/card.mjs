// Ski Run: the card's pictures and its 6-second loop, from the game itself (Chromium with the graphics card, ?q=high),
// the game's buttons hidden, the game stepped by hand (DV.pause + DV.step) and skied by the same robot as the test.
// Silent (tools/check/silent.mjs).
//   node tools/ski/card.mjs <build.html> <outdir> [pics|loop|before|all] [base build.html, for before]
// Pictures: 1_start.png, 2_carve.png, 3_air.png. Loop: loop/f0000.png ... (640x360, 30 a second, 6 s).
// Before/after: before/<n>_main.png and before/<n>_ski.png, the same cameras in both builds.
import { chromium } from '../check/silent.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const [file, out, what = 'all', baseFile] = process.argv.slice(2);
mkdirSync(out + '/loop', { recursive: true }); mkdirSync(out + '/before', { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const HIDE = '#hud, #ui, .hud, #toast, #guide, #guideArrow, #stick, #jump, #look, #goal, #gems, #snd, #menuBtn, #shot, #ride, #sizeBtn, #spd, #gearTip, #verHud, #nest, #stickRest, #skiBar, #skiBtns, #skiTip, #skiCard, #labPill, #eyeBtn { visibility: hidden !important; }';
// the course's frame (src/version/ski_course.js), for the cameras of the build without the version
const CRS = { ax: 6612, az: 25068.2, ux: 0.965926, uz: -0.258819 };

async function open(f, w, h, ski = true) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(f) + '?q=high&noguide');
  await page.waitForFunction(() => window.DV && /\b[mg]\b/.test(document.body.className), null, { timeout: 120000 });
  await page.click('#go'); await page.waitForTimeout(2500);
  await page.addStyleTag({ content: HIDE });
  await page.evaluate(([CRS, ski]) => {
    const D = window.DV; D.time && D.time(14, true);
    window.__c = (s, t, up = 0) => { const x = CRS.ax + CRS.ux * s - CRS.uz * t, z = CRS.az + CRS.uz * s + CRS.ux * t; return [x, D.terrain(x, z) + up, z]; };
    // the camera relative to the duck: a metres along the run, s metres to its right, h up; looking at the duck (la: metres ahead of it)
    window.__cam = (a, s, h, la = 0, fov = 55) => { const P = D.P.pos; D.free = { pos: [P.x + CRS.ux * a - CRS.uz * s, P.y + h, P.z + CRS.uz * a + CRS.ux * s], look: [P.x + CRS.ux * la, P.y + 0.3, P.z + CRS.uz * la], fov }; };
    if (!ski) return;
    const S = D.ski, L = S.LAYOUT, A = D.auto, wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v)), cs = [0, 0];
    window.__bot = (tuck = 0.08) => {
      const K = S.K; if (!K) return;
      S.toCourse(K.x, K.z, cs); const s = cs[0], tt = cs[1], next = S.R.st === 'run' ? S.R.next : L.gates.findIndex((g) => g.s > s + 2), gate = L.gates[next];
      let aimS = 760, aimT = 0;
      if (gate) { aimS = gate.s + (gate.s - s < 22 ? 4 : 0); aimT = gate.t; if (s > gate.s - 6 && L.gates[next + 1]) { aimS = L.gates[next + 1].s; aimT = L.gates[next + 1].t; } }
      const [ax, , az] = __c(aimS, aimT), want = Math.atan2(ax - K.x, -(az - K.z)), err = wrap(want - K.yaw), v = Math.hypot(K.vx, K.vz);
      A.on = true; A.go = 1; A.cruise = 0; A.x = window.__hard ? (err > 0 ? 1 : -1) : K.grounded ? Math.max(-1, Math.min(1, err * 3)) : 0; A.y = v < 7 ? 1 : 0; A.boost = Math.abs(err) < tuck && v > 7 ? 1 : 0;
      const kk = S.onKicker(s, tt); A.jump = kk && kk.toLip < 0.3 * v && kk.toLip > 0.2 ? 1 : 0;
    };
    window.__run = (secs, tuck) => { for (let i = 0; i < Math.round(secs * 30); i++) { __bot(tuck); D.step(1 / 30); } };
    window.__s = () => { const K = S.K; S.toCourse(K.x, K.z, cs); return { s: cs[0], t: cs[1], v: Math.hypot(K.vx, K.vz), air: !K.grounded, skid: K.skid }; };
    D.pause(true);
  }, [CRS, ski]);
  return { ctx, page, errs };
}
const shot = (page, name) => page.screenshot({ path: `${out}/${name}.png` });

if (what === 'pics' || what === 'all') {
  const { ctx, page, errs } = await open(file, 1280, 720);
  const log = [];
  // 1. the start: skis on at the gate, the START banner over the run, the gates going down the mountain
  await page.evaluate(() => { DV.ski.toStart('gate'); let k = 0; while (k++ < 300 && __s().s < 9) __run(1 / 30, 0); __cam(7, 3.2, 1.0, -2, 55); DV.step(1 / 30); DV.step(1 / 30); });
  await shot(page, '1_start'); log.push(['1_start', await page.evaluate(() => __s())]);
  // 2. carving between gates at speed, snow flying: from ahead and to the side, low
  await page.evaluate(() => { DV.ski.toStart('gate'); __run(1, 0); let k = 0; while (k++ < 2000 && __s().s < 150) __run(1 / 30, 0.02); window.__hard = 1; __run(0.45, 0); window.__hard = 0; __cam(4.5, 3, 0.8, 0, 50); DV.step(1 / 30); });
  await shot(page, '2_carve'); log.push(['2_carve', await page.evaluate(() => __s())]);
  // 3. in the air off the first kicker: from the side
  await page.evaluate(() => { DV.ski.toStart('kicker'); let k = 0; while (k++ < 400 && !__s().air) __run(1 / 30); __run(0.35); __cam(-3, -6.5, 1.1, 2, 56); DV.step(1 / 30); });
  await shot(page, '3_air'); log.push(['3_air', await page.evaluate(() => __s())]);
  console.log('pics', JSON.stringify(log), JSON.stringify(errs));
  await ctx.close();
}
if (what === 'loop' || what === 'all') {
  const { ctx, page, errs } = await open(file, 640, 360);
  // 6 s: at speed towards the first kicker, the lip, the flight, the landing; the camera from behind round to the side
  await page.evaluate(() => { DV.ski.toStart('kicker'); __run(0.1); });
  for (let f = 0; f < 180; f++) {
    await page.evaluate((f) => { const k = f / 180; __bot(); DV.step(1 / 30); __cam(-4.6 + 3 * k, -1 - 3.6 * k, 1.8 - 0.9 * k, 7 - 5 * k, 60); DV.step(0.0001); }, f);
    await page.screenshot({ path: `${out}/loop/f${String(f).padStart(4, '0')}.png` });
  }
  console.log('loop', JSON.stringify(await page.evaluate(() => __s())), JSON.stringify(errs));
  await ctx.close();
}
if ((what === 'before' || what === 'all') && baseFile) {
  // the same places in the game without the version (the mountain as it was) and with it
  const cams = [
    { n: '1_top', s: -12, t: 0, from: [-22, 0, 7], to: [40, 0, 0] },
    { n: '2_mid', s: 300, t: 0, from: [255, -14, 8], to: [330, 4, 0] },
  ];
  // the piste's height (src/version/ski_course.js), so that both builds get the very same camera
  const PH = (s) => { const x = Math.min(1, Math.max(0, s / 700)); return 341.4 - 123.1 * (x - 0.6 * Math.sin(2 * Math.PI * x) / (2 * Math.PI)); };
  const xyz = (s, t, up) => [CRS.ax + CRS.ux * s - CRS.uz * t, PH(s) + up, CRS.az + CRS.uz * s + CRS.ux * t];
  for (const c of cams) { c.pos = xyz(...c.from); c.look = xyz(...c.to); }
  for (const c of cams) c.yaw = Math.atan2(CRS.ux, -CRS.uz);
  for (const [label, f, ski] of [['main', baseFile, false], ['ski', file, true]]) {
    const { ctx, page, errs } = await open(f, 1280, 720, ski);
    for (const c of cams) {
      await page.evaluate((c) => { const D = window.DV; if (D.ski) D.ski.skisOff(); const p = __c(c.s, c.t); D.player.place(p[0], p[2]); D.P.yaw = c.yaw; D.pause(true); for (let i = 0; i < 20; i++) D.step(1 / 30); D.free = { pos: c.pos, look: c.look, fov: 60 }; D.step(1 / 30); D.step(1 / 30); }, c);
      await shot(page, `before/${c.n}_${label}`);
    }
    console.log('before', label, JSON.stringify(errs));
    await ctx.close();
  }
}
await browser.close();
writeFileSync(`${out}/done.txt`, new Date().toISOString());
