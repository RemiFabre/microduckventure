import { chromium, webkit, SILENT_INIT } from './check/silent.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const [file, out, bname = 'chromium', motion = 'no-preference'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const B = bname === 'webkit' ? webkit : chromium;
const browser = await B.launch({ headless: true, args: bname === 'chromium' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] : [] });
const R = { file: file.split('/').pop(), browser: bname, motion }, checks = [];
const ok = (name, pass, info) => { checks.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + '  ' + JSON.stringify(info)); };

async function open(q) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1, reducedMotion: motion });
  await ctx.addInitScript({ path: SILENT_INIT });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await page.goto('file://' + file + q);
  await page.waitForFunction(() => window.DV && /\b[mg]\b/.test(document.body.className), null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  if (await page.evaluate(() => document.body.classList.contains('m'))) { const go = await page.$('#go'); if (go) await go.click(); }
  await page.waitForTimeout(1500);
  await page.evaluate(() => { DV.pause(true); window.__st = (n = 1) => { for (let i = 0; i < n; i++) DV.step(1 / 30); return { y: DV.P.pos.y, vy: DV.P.vel.y, g: !!DV.P.grounded, mode: DV.P.mode, grav: DV.P.grav, w: DV.space && DV.space.world ? DV.space.world.id : '' }; }; });
  return { ctx, page, errs };
}
const step = (page, n = 1) => page.evaluate((n) => __st(n), n);
// away from the scooter (Space beside a vehicle gets in): a quarter turn, then 2.5 s on foot
async function away(page) {
  await page.evaluate(() => { if (DV.P.veh && DV.player.stepOut) DV.player.stepOut(); DV.player.setMode('walk'); DV.P.yaw += Math.PI / 2; DV.P.cam.yaw = DV.P.yaw; });
  await page.keyboard.down('ArrowUp'); await step(page, 75); await page.keyboard.up('ArrowUp'); await step(page, 20);
  return page.evaluate(() => ({ mode: DV.P.mode, veh: !!DV.P.veh }));
}
async function settle(page) { for (let i = 0; i < 150; i++) { const s = await step(page); if (s.g) return s; } return step(page, 0); }
// a jump: Space for 2 frames; down: 'top' presses Down at the top (a fresh press), 'held' holds it from before the jump
async function jump(page, down = '') {
  if (down === 'held') { await page.keyboard.down('ArrowDown'); await step(page, 10); }
  const s0 = await settle(page), y0 = s0.y;
  await page.keyboard.down('Space'); await step(page, 2); await page.keyboard.up('Space');
  let f = 2, top = -1, peak = y0, pressed = false, left = false;
  for (; f < 30 * 20; f++) {
    const s = await step(page);
    if (!s.g) left = true;
    peak = Math.max(peak, s.y);
    if (top < 0 && s.vy <= 0 && left) { top = f; if (down === 'top' && !pressed) { await page.keyboard.down('ArrowDown'); pressed = true; } }
    if (left && s.g) break;
  }
  await page.keyboard.up('ArrowDown');
  const mode = await page.evaluate(() => DV.P.mode);
  return { air: +(f / 30).toFixed(2), rise: +(top / 30).toFixed(2), topToGround: +((f - top) / 30).toFixed(2), peak: +(peak - y0).toFixed(1), mode };
}

// ---- on the Pebble, on foot
{
  const { ctx, page, errs } = await open('?q=high&goto=pebble&play');
  await page.evaluate(() => DV.play && DV.play());
  await page.waitForFunction(() => DV.space && DV.space.world && DV.space.world.id === 'pebble', null, { timeout: 30000, polling: 200 }).catch(() => {});
  await page.evaluate(() => DV.pause(false)); await page.keyboard.press('Digit1'); await page.waitForTimeout(600); await page.evaluate(() => DV.pause(true));
  const aw = await away(page); const s = await settle(page);
  R.pebble = { world: s.w, grav: s.grav, mode: s.mode, veh: aw.veh, canFly: await page.evaluate(() => !!DV.P.can.fly) };
  ok('on the Pebble, on foot, no wings, away from the scooter', s.w === 'pebble' && s.mode === 'walk' && !R.pebble.veh && !R.pebble.canFly, R.pebble);
  R.plain = await jump(page); ok('a plain jump on the Pebble lands, on foot', R.plain.mode === 'walk' && R.plain.air > 0.3 && R.plain.air < 19, R.plain);
  R.dropTop = await jump(page, 'top'); ok('Down at the top of a jump drops: top to ground under 0.9 s and under half the plain one', R.dropTop.mode === 'walk' && R.dropTop.topToGround < 0.9 && R.dropTop.topToGround < R.plain.topToGround / 2 + 0.05, R.dropTop);
  R.held = await jump(page, 'held'); ok('Down held from the ground, then a jump: still a whole jump', R.held.mode === 'walk' && Math.abs(R.held.air - R.plain.air) < 0.25, R.held);
  // Down on the ground: backs up (the speed along the heading below zero)
  await settle(page); await page.keyboard.down('ArrowDown'); await step(page, 20);
  const back = await page.evaluate(() => { const P = DV.P; return +(P.vel.x * Math.sin(P.yaw) - P.vel.z * Math.cos(P.yaw)).toFixed(2); });
  await page.keyboard.up('ArrowDown'); await step(page, 10);
  ok('Down on the ground backs up', back < -0.5, { along: back });
  // the wings: a jump takes off; Down in the flight is the flight's own (no drop: the duck stays flying)
  await page.evaluate(() => DV.pause(false)); await page.keyboard.press('Digit4'); await page.waitForTimeout(600); await page.evaluate(() => DV.pause(true));
  // (Down in a flight is the flight's own: it goes down and lands. The drop is on foot only: the trace, height and mode
  // each 5 frames, is compared between builds)
  const y0 = (await settle(page)).y; await page.keyboard.down('Space'); await step(page, 2); await page.keyboard.up('Space'); const f0 = await step(page, 15);
  const trace = []; await page.keyboard.down('ArrowDown'); for (let i = 0; i < 8; i++) { const s = await step(page, 5); trace.push([s.mode, +(s.y - y0).toFixed(1)]); } await page.keyboard.up('ArrowDown');
  R.wings = { canFly: await page.evaluate(() => !!DV.P.can.fly), takeOff: f0.mode, downTrace: trace };
  ok('with the wings: a jump takes off (Down then is the flight\'s own)', R.wings.canFly && f0.mode !== 'walk', R.wings);
  ok('no page errors (Pebble on foot)', !errs.length, errs);
  await ctx.close();
}
// ---- on the Pebble, the scooter: a hop, then its road over the ramps
{
  const { ctx, page, errs } = await open('?q=high&goto=pebble&play');
  await page.waitForFunction(() => DV.space && DV.space.world && DV.space.world.id === 'pebble', null, { timeout: 30000, polling: 200 }).catch(() => {});
  await page.evaluate(() => DV.pause(false)); await page.keyboard.press('Digit1'); await page.waitForTimeout(600); await page.evaluate(() => DV.pause(true));
  await settle(page); await page.keyboard.down('Space'); await step(page, 3); await page.keyboard.up('Space'); await step(page, 10);
  const inCar = (await step(page, 0)).mode;
  await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift'); await step(page, 60);
  // a hop at speed: its air time (the scooter's own gravity takes a hint of the world's)
  let hop = 0, air = false; await page.keyboard.down('Space'); await step(page, 2); await page.keyboard.up('Space');
  for (let f = 0; f < 300; f++) { const g = await page.evaluate(() => { DV.step(1 / 30); const S = DV.lab && DV.lab.stunts; return S && S.st ? !!S.st.air : !DV.P.grounded; }); if (g) { air = true; hop++; } else if (air) break; }
  // 25 s along the road: the ramps
  let maxAir = 0, cur = 0, stuck = 0, last = null, d = 0;
  for (let f = 0; f < 750; f++) {
    const s = await page.evaluate(() => { DV.step(1 / 30); const S = DV.lab && DV.lab.stunts, P = DV.P; return { air: S && S.st ? !!S.st.air : !P.grounded, sp: Math.hypot(P.vel.x, P.vel.z), tricks: S && S.st ? S.st.tricks : -1, best: S && S.st ? S.st.best : '', mode: P.mode }; });
    if (s.air) { cur++; maxAir = Math.max(maxAir, cur); } else cur = 0;
    if (s.sp < 1) stuck++; d += s.sp / 30; last = s;
  }
  await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift');
  R.scooter = { mode: inCar, hopAir: +(hop / 30).toFixed(2), road: { metres: Math.round(d), longestAir: +(maxAir / 30).toFixed(2), tricks: last.tricks, best: last.best, slowFrames: stuck, mode: last.mode } };
  ok('the scooter: in it, a hop lands, 25 s on its road without getting stuck', inCar === 'drive' && hop > 3 && stuck < 60 && last.mode === 'drive', R.scooter);
  ok('no page errors (scooter)', !errs.length, errs);
  await ctx.close();
}
// ---- at home on the Earth: Down at the top of a jump changes nothing
{
  const { ctx, page, errs } = await open('?q=high&start=jet&play');
  await page.evaluate(() => DV.pause(false)); await page.keyboard.press('Digit1'); await page.waitForTimeout(600); await page.evaluate(() => DV.pause(true));
  await page.evaluate(() => { DV.player.setMode('walk'); DV.P.vel.set(0, 0, 0); });
  const s = await settle(page);
  R.earth = { grav: s.grav, plain: await jump(page), dropTop: await jump(page, 'top') };
  ok('on the Earth: Down at the top changes nothing', s.grav === 1 && Math.abs(R.earth.plain.air - R.earth.dropTop.air) < 0.1, R.earth);
  ok('no page errors (Earth)', !errs.length, errs);
  await ctx.close();
}
await browser.close();
R.checks = checks; R.allPass = checks.every((c) => c.pass);
writeFileSync(`${out}/pebble_${bname}_${motion}.json`, JSON.stringify(R, null, 1));
console.log(R.allPass ? 'ALL PASS' : 'SOME FAILED');
