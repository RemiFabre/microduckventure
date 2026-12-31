import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out, file = 'dist/next.html', part = 'all'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const errs = [], R = {};
const open = async (query) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + query);
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(1200);
  return page;
};
const toastOf = (page) => page.evaluate(() => { const e = document.getElementById('toast'); return e && e.classList.contains('on') ? e.innerText.replace(/\n+/g, ' | ') : ''; });
const st = (page) => page.evaluate(() => { const P = DV.P; return { mode: P.mode, kmh: Math.round(Math.hypot(P.vel.x, P.vel.y, P.vel.z) * 3.6), y: +P.pos.y.toFixed(1), sky: !!P.sky, drop: !!P.drop, ride: (document.getElementById('rideName') || {}).textContent || '', size: P.size }; });
// samples the speed along the keel every 250 ms for n samples
const speeds = async (page, n) => { const a = []; for (let i = 0; i < n; i++) { await page.waitForTimeout(250); a.push(await page.evaluate(() => { const P = DV.P; return Math.round((P.vel.x * Math.sin(P.yaw) - P.vel.z * Math.cos(P.yaw)) * 3.6); })); } return a; };

if (part === 'all' || part === 'boat') {
  const page = await open('start=boat');
  const f = await page.evaluate(() => { const o = DV.gems.by('freedom'), r = DV.ramps.near(o.pos.x, o.pos.z); return o.placed && r ? { gem: o.pos.toArray().map((v) => +v.toFixed(1)), ramp: r } : null; });
  R.freedomAt = f;
  // open water: 300 m before the ramp, sailing away from it
  const away = (d) => page.evaluate(([r, d]) => { const P = DV.P; DV.player.place(r.x - r.dx * d, r.z - r.dz * d); DV.player.setMode('boat'); P.yaw = P.cam.yaw = Math.atan2(-r.dx, r.dz); P.vel.set(0, 0, 0); }, [f.ramp, d]);
  const toward = (d) => page.evaluate(([r, d]) => { const P = DV.P; DV.player.place(r.x - r.dx * d, r.z - r.dz * d); DV.player.setMode('boat'); P.yaw = P.cam.yaw = Math.atan2(r.dx, -r.dz); P.vel.set(0, 0, 0); P.spin = 0; }, [f.ramp, d]);
  await toward(290); await page.waitForTimeout(600); // (open water lies between here and the ramp; behind is a shore)
  // 1. the boost builds up
  await page.keyboard.down('Shift'); R.boostKmh = await speeds(page, 14); await page.keyboard.up('Shift');
  // 2. the back arrow brakes, lifts the bow, then backs slowly
  await page.keyboard.down('ArrowDown'); const b = await speeds(page, 3); const bow = await page.evaluate(() => +DV.P.bow.toFixed(2)); await page.screenshot({ path: `${out}_brake.png` });
  const b2 = await speeds(page, 9); await page.keyboard.up('ArrowDown'); R.brakeKmh = [...b, ...b2]; R.bowAt750ms = bow;
  // 3. Escape is a pause
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const p0 = await page.evaluate(() => ({ x: DV.P.pos.x, z: DV.P.pos.z, menu: document.body.classList.contains('m') })); await page.waitForTimeout(1200);
  const p1 = await page.evaluate(() => ({ x: DV.P.pos.x, z: DV.P.pos.z }));
  await page.keyboard.up('ArrowUp'); await page.screenshot({ path: `${out}_pause.png` });
  // (Escape again resumes; with a panel open it only closes the panel)
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); const escResumes = await page.evaluate(() => !document.body.classList.contains('m'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.click('#optBtn'); await page.waitForTimeout(200); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const escPanel = await page.evaluate(() => ({ menu: document.body.classList.contains('m'), panel: !!document.querySelector('.panel.on') }));
  await page.click('#go'); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(800); const p2 = await page.evaluate(() => ({ x: DV.P.pos.x, z: DV.P.pos.z })); await page.keyboard.up('ArrowUp');
  R.pause = { escResumes, escWithPanel: escPanel, menuOpen: p0.menu, movedWhilePaused: +Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2), movedAfterResume: +Math.hypot(p2.x - p1.x, p2.z - p1.z).toFixed(1) };
  // 4. the camera: V and the arrows, then a tap on V; the eye button dragged, then tapped
  const cam = () => page.evaluate(() => ({ yaw: +DV.P.cam.fx.yaw.toFixed(2), pitch: +DV.P.cam.fx.pitch.toFixed(2), duckYaw: +DV.P.yaw.toFixed(3), on: document.getElementById('look').classList.contains('on') }));
  const c0 = await cam();
  await page.keyboard.down('KeyV'); await page.keyboard.down('ArrowRight'); await page.waitForTimeout(700); await page.keyboard.up('ArrowRight'); await page.keyboard.up('KeyV'); await page.waitForTimeout(200);
  const c1 = await cam(); await page.screenshot({ path: `${out}_look_key.png` });
  await page.keyboard.press('KeyV'); await page.waitForTimeout(900); const c2 = await cam();
  const bb = await page.locator('#look').boundingBox();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await page.mouse.move(bb.x - 260, bb.y - 60, { steps: 12 }); await page.mouse.up(); await page.waitForTimeout(200);
  const c3 = await cam(); await page.screenshot({ path: `${out}_look_drag.png` });
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForTimeout(900); const c4 = await cam();
  R.camera = { start: c0, keyHeld: c1, keyTap: c2, dragged: c3, tapped: c4, button: [Math.round(bb.x), Math.round(bb.y), Math.round(bb.width)] };
  // 5. Q and E step through the vehicles
  await page.keyboard.press('KeyQ'); await page.waitForTimeout(500); const q1 = await st(page);
  await page.keyboard.press('KeyE'); await page.waitForTimeout(900); const q2 = await st(page);
  R.keysQE = { afterQ: q1.ride + ' / ' + q1.mode, afterE: q2.ride + ' / ' + q2.mode };
  // 6. the Freedom jump: where the boat flies. Flat out from 300 m; then at cruising speed with a hop on the lip
  const arc = (keys, hopAt) => page.evaluate(([r, hopAt]) => new Promise((res) => {
    const P = DV.P, o = DV.gems.by('freedom'); let top = 0, at = 0, dmin = 1e9, v = 0, lg = 0, hopped = false, air = 0, t0 = performance.now(); const pts = [];
    (function f() {
      const s = (P.pos.x - r.x) * r.dx + (P.pos.z - r.z) * r.dz, side = (P.pos.x - r.x) * -r.dz + (P.pos.z - r.z) * r.dx;
      if (hopAt !== null && !hopped && s > hopAt) { hopped = true; dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ' })); setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', key: ' ' })), 60); }
      if (s > 0 && P.pos.y > 1.2) { air++; if (air % 6 === 0) pts.push([Math.round(s), +P.pos.y.toFixed(1)]); if (P.pos.y > top) { top = P.pos.y; at = s; v = Math.hypot(P.vel.x, P.vel.z); lg = P.lg; } }
      dmin = Math.min(dmin, o.pos.distanceTo(P.pos));
      if (o.got || s > 160 || performance.now() - t0 > 12000) res({ got: o.got, top: +top.toFixed(1), topAt: Math.round(at), kmhAtTop: Math.round(v * 3.6), gearAtTop: lg, dmin: +dmin.toFixed(1), side: +side.toFixed(1), pts }); else requestAnimationFrame(f);
    })();
  }), [f.ramp, hopAt]);
  await toward(150); await page.waitForTimeout(400);
  await page.keyboard.down('ArrowUp'); const slow = await arc(null, -1.5); await page.keyboard.up('ArrowUp'); R.freedomSlowHop = slow;
  const gotSlow = slow.got; await page.waitForTimeout(600);
  await toward(300); await page.waitForTimeout(400);
  // flat out is gear 3 since the gears came: Shift tapped up as a player does (a new press within 0.6 s of letting go is
  // one gear up, player.js), then held all the way; the gem must be got
  await page.keyboard.down('ArrowUp');
  for (let i = 0; i < 2; i++) { await page.keyboard.down('Shift'); await page.waitForTimeout(90); await page.keyboard.up('Shift'); await page.waitForTimeout(90); }
  await page.keyboard.down('Shift'); await page.waitForTimeout(90); const gear = await page.evaluate(() => DV.P.lg);
  const fast = await arc(null, null); await page.keyboard.up('Shift'); await page.keyboard.up('ArrowUp'); R.freedomFlatOut = { gearTapped: gear, ...fast };
  R.freedomNote = gotSlow ? 'the slow run already took the gem: the flat-out numbers show the arc only' : '';
  await page.waitForTimeout(500); await page.screenshot({ path: `${out}_freedom.png` });
  await page.close();
}

if (part === 'all' || part === 'air') {
  const page = await open('start=jet');
  const f = await page.evaluate(() => { const o = DV.gems.by('freedom'), r = DV.ramps.near(o.pos.x, o.pos.z); return { x: r.x - r.dx * 200 - 400, z: r.z - r.dz * 200 - 400, depth: +DV.terrain(r.x - r.dx * 200, r.z - r.dz * 200).toFixed(1) }; }); R.seaDepth = f.depth;
  // 7. the boat chosen in the air falls to the sea
  await page.evaluate((f) => { const P = DV.P; DV.player.place(f.x + 400, f.z + 400, 300); DV.player.setMode('fly'); P.vel.set(30, 0, 0); P.pitch = 0; P.hover = false; }, f);
  await page.waitForTimeout(500); await page.keyboard.press('Digit3'); await page.waitForTimeout(250);
  const a0 = await st(page), t0 = await toastOf(page); await page.screenshot({ path: `${out}_falls.png` });
  let secs = 0; while (secs < 8) { await page.waitForTimeout(250); secs += 0.25; if ((await page.evaluate(() => DV.P.mode)) === 'boat') break; }
  const a1 = await st(page); await page.waitForTimeout(500); await page.screenshot({ path: `${out}_landed.png` });
  await page.keyboard.press('Digit3'); await page.waitForTimeout(1200); const a2 = await st(page);
  await page.keyboard.press('Digit4'); await page.waitForTimeout(1500); const a3 = await st(page);
  R.boatInAir = { chosen: a0, toast: t0, secsToSea: secs, onSea: a1, key3Again: a2, wings: a3 };
  // 8. in space the vehicle arrows step over the wings to the boat, and it sails
  await page.evaluate(() => DV.go('space')); await page.waitForTimeout(2500);
  const s0 = await st(page); await page.keyboard.press('KeyQ'); await page.waitForTimeout(400); const s1 = await st(page), t1 = await toastOf(page);
  await page.keyboard.down('Shift'); await page.waitForTimeout(2000); await page.keyboard.up('Shift'); const s2 = await st(page); await page.screenshot({ path: `${out}_solar_sail.png` });
  await page.keyboard.press('KeyE'); await page.waitForTimeout(400); const s3 = await st(page);
  // under 12 km the sailing boat falls; the jetpack stops the fall
  await page.keyboard.press('KeyQ'); await page.waitForTimeout(300);
  await page.evaluate((f) => { const P = DV.P; DV.player.place(f.x + 400, f.z + 400, 11000); P.vel.set(0, 0, 0); P.pitch = 0; }, f); await page.waitForTimeout(3000);
  const s4 = await st(page), t4 = await toastOf(page); await page.keyboard.press('Digit5'); await page.waitForTimeout(1500); const s5 = await st(page); const y5 = s5.y; await page.waitForTimeout(1000); const s6 = await st(page);
  R.space = { before: s0, afterQ: s1, toast: t1, boosted: s2, afterE: s3, at11km: s4, toast11: t4, jetAgain: s5, fallIn1s: +(y5 - s6.y).toFixed(1) };
  await page.close();
}

if (part === 'all' || part === 'drive') {
  const page = await open('start=jet');
  await page.waitForFunction(() => DV.space && DV.space.vehicles && DV.space.vehicles.length, null, { timeout: 30000 });
  // 9. at the wheel of the rover: the duck stands; with up and down reversed, the up arrow still drives forward
  await page.keyboard.press('KeyI'); await page.waitForTimeout(200);
  const inv = await page.evaluate(() => { try { return JSON.stringify(Object.keys(localStorage)).slice(0, 200); } catch { return ''; } });
  await page.evaluate(() => DV.go('rover')); await page.waitForTimeout(3500);
  await page.keyboard.press('Space'); await page.waitForTimeout(1200); const d0 = await st(page);
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500);
  const d1 = await page.evaluate(() => { const P = DV.P; return { mode: P.mode, fwdKmh: Math.round((P.vel.x * Math.sin(P.yaw) - P.vel.z * Math.cos(P.yaw)) * 3.6), prone: +P.prone.toFixed(2) }; });
  await page.screenshot({ path: `${out}_drive.png` }); await page.keyboard.up('ArrowUp');
  // 10. the giant: key G at the wheel steps out and grows (the shortcut "Giant" gives the star)
  await page.evaluate(() => { const b = [...document.querySelectorAll('#tUnlock button')].find((x) => x.textContent === 'Giant'); b && b.click(); }); await page.waitForTimeout(2500);
  const d2 = await st(page); await page.screenshot({ path: `${out}_giant_out.png` });
  await page.keyboard.press('KeyG'); await page.waitForTimeout(2200); const d3 = await st(page);
  R.drive = { keys: inv, atWheel: d0, upArrowReversedSetting: d1, afterGiant: d2, afterG: d3 };
  await page.close();
}
console.log(JSON.stringify({ ...R, errs }));
// the Freedom gem must be taken flat out (gear 3), and not at a cruise with a hop
if (R.freedomFlatOut) {
  const fl = R.freedomFlatOut, sl = R.freedomSlowHop || {}, ok = fl.got && fl.gearTapped === 3 && !sl.got;
  console.log(`${ok ? 'PASS' : 'FAIL'} the Freedom gem flat out in gear 3: ${JSON.stringify({ gearTapped: fl.gearTapped, gearAtTop: fl.gearAtTop, got: fl.got, kmhAtTop: fl.kmhAtTop, top: fl.top, dmin: fl.dmin, slowHopGot: !!sl.got })}`);
  if (!ok) process.exitCode = 1;
}
await browser.close();
