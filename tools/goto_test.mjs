// The test shortcuts (Options > Test shortcuts, key T, ?goto=): every jump, one after the other in the same game,
// so that each change of the game's coordinates (Earth, a world, far space, back) is crossed. Then: the Energy gem
// in the volcano, the last vehicle brought to another world with key 6, and the black hole to the end (the Mass
// gem, the tunnel, back over home).
//   node tools/goto_test.mjs <out prefix> [file] [part: jumps,volcano,summon,hole]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'goto', file = 'dist/next.html', parts = 'jumps,volcano,summon,hole'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const errs = [];
const open = async (query) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + query);
  await page.waitForFunction(() => window.DV && DV.P && DV.gems && document.body.classList.contains('g'), null, { timeout: 90000 });
  await page.waitForTimeout(1500);
  return page;
};
const st = (page) => page.evaluate(() => { const P = DV.P, e = document.getElementById('toast'); return { mode: P.mode, world: DV.space.world ? DV.space.world.id : null, pos: P.pos.toArray().map(Math.round), earthAlt: Math.round(DV.space.earthAlt ?? -1), over: Math.round(P.pos.y - DV.terrain(P.pos.x, P.pos.z)), veh: P.veh ? P.veh.id : null, ride: document.getElementById('rideName').textContent, toast: e && e.classList.contains('on') ? e.innerText.replace(/\n+/g, ' | ') : '' }; });
const R = {};
if (parts.includes('jumps')) {
  const page = await open('start=sea');
  // the list itself: key T, then a button
  await page.keyboard.press('t'); await page.waitForTimeout(500);
  R.panel = await page.evaluate(() => ({ on: document.getElementById('tests').classList.contains('on'), unlock: [...document.querySelectorAll('#tUnlock button')].map((b) => b.textContent), earth: [...document.querySelectorAll('#tEarth button')].map((b) => b.textContent), space: [...document.querySelectorAll('#tSpace button')].map((b) => b.textContent) }));
  await page.screenshot({ path: `${out}_0_panel.png` });
  await page.click('#tEarth button:nth-child(2)'); await page.waitForTimeout(2500);
  R.pitByButton = await st(page); await page.screenshot({ path: `${out}_1_pit.png` });
  const ids = await page.evaluate(() => ['ramp', 'storm', 'summit', 'far', 'home', 'space', ...DV.space.worlds.map((w) => w.id), 'far', ...DV.space.vehicles.map((v) => v.id), 'pit', 'star', 'reactor', 'volcano', 'home', 'hole', 'storm']);
  R.jumps = [];
  for (const id of ids) {
    const ok = await page.evaluate((id) => DV.go(id), id);
    await page.waitForTimeout(3200);
    const s = await st(page); s.id = id; s.ok = ok;
    s.near = await page.evaluate((id) => { const P = DV.P, g = { ramp: 'freedom', storm: 'current', summit: 'temperature', far: 'distance', pit: 'pressure', volcano: 'energy' }[id], v = DV.space.vehicles.find((c) => c.id === id); if (g) { const o = DV.gems.by(g); return o.here ? Math.round(o.pos.distanceTo(P.pos)) : 'gem not here'; } if (v) return Math.round(v.pos.distanceTo(P.pos)); if (id === 'hole') return Math.round(DV.space.spots.blackhole.distanceTo(P.pos) / 1000) + ' km'; if (id === 'home') { const h = DV.quest.spots.home; return Math.round(Math.hypot(P.pos.x - h.x, P.pos.z - h.z)); } return null; }, id);
    R.jumps.push(s);
    await page.screenshot({ path: `${out}_j_${R.jumps.length}_${id}.png` });
  }
  await page.close();
}
if (parts.includes('volcano')) {
  const page = await open('start=jet&goto=volcano');
  await page.waitForFunction(() => DV.space.world && DV.space.world.id === 'ember', null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(3000);
  R.volcano = await st(page);
  R.volcano.gem = await page.evaluate(() => { const o = DV.gems.by('energy'); return { here: !!o.here, d: Math.round(o.pos.distanceTo(DV.P.pos)), beam: o.beam.visible }; });
  await page.screenshot({ path: `${out}_v_1_over.png` });
  // the shortcut arrives level, facing it from the side: aim at it, then flat out towards it with the real key
  await page.evaluate(() => { const P = DV.P, g = DV.gems.by('energy').pos, dx = g.x - P.pos.x, dy = g.y - P.pos.y, dz = g.z - P.pos.z;
    P.hover = false; P.yaw = P.cam.yaw = Math.atan2(dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); });
  await page.keyboard.down('Shift');
  const got = await page.waitForFunction(() => DV.gems.by('energy').got, null, { timeout: 25000 }).then(() => true, () => false);
  await page.keyboard.up('Shift'); await page.waitForTimeout(900);
  R.volcano.got = got; R.volcano.card = await page.evaluate(() => document.getElementById('gemCard').innerText.replace(/\n+/g, ' | ')); R.volcano.dash = await page.evaluate(() => DV.P.pow.dash);
  await page.screenshot({ path: `${out}_v_2_card.png` });
  if (parts.includes('summon')) {
    // land, then key 6: the rover (never driven in this game: the save is told it was) comes to Ember
    await page.keyboard.down('Space');
    const walk = await page.waitForFunction(() => DV.P.mode === 'walk' && DV.P.grounded, null, { timeout: 20000 }).then(() => true, () => false);
    await page.keyboard.up('Space'); await page.waitForTimeout(800);
    await page.evaluate(() => { DV.save.car = 'rover'; });
    await page.keyboard.press('6'); await page.waitForTimeout(1500);
    R.summon = { walk, ...(await st(page)) };
    R.summon.car = await page.evaluate(() => { const v = DV.space.vehicles.find((c) => c.id === 'rover'); return { world: v.world, ridden: !!v.ridden, visible: v.group.visible, d: +v.pos.distanceTo(DV.P.pos).toFixed(1) }; });
    await page.screenshot({ path: `${out}_s_1_in.png` });
    const p0 = await page.evaluate(() => DV.P.pos.toArray());
    await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift'); await page.waitForTimeout(3000);
    R.summon.drive = { ...(await st(page)), moved: await page.evaluate((p0) => +Math.hypot(DV.P.pos.x - p0[0], DV.P.pos.z - p0[2]).toFixed(1), p0), kmh: await page.evaluate(() => Math.round(DV.P.speed * 3.6)) };
    await page.screenshot({ path: `${out}_s_2_drive.png` });
    await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift');
    await page.keyboard.press('1'); await page.waitForTimeout(800); R.summon.out = await st(page);
  }
  await page.close();
}
if (parts.includes('hole')) {
  const page = await open('start=jet&goto=hole');
  await page.waitForTimeout(3500);
  R.hole = { start: await st(page), km: await page.evaluate(() => Math.round(DV.space.spots.blackhole.distanceTo(DV.P.pos) / 1000)), state: await page.evaluate(() => ({ ...DV.space.hole })) };
  await page.screenshot({ path: `${out}_h_1_far.png` });
  // straight at it, flat out, up the gears
  await page.evaluate(() => { DV.P.hover = false; });
  await page.keyboard.down('Shift');
  for (let i = 0; i < 2; i++) { await page.waitForTimeout(1500); await page.keyboard.up('Shift'); await page.waitForTimeout(120); await page.keyboard.down('Shift'); }
  R.hole.log = [];
  const t0 = Date.now(); let shot = 0;
  while (Date.now() - t0 < 60000) {
    const s = await page.evaluate(() => ({ state: DV.space.hole.state, pull: +DV.space.hole.pull.toFixed(2), km: Math.round(DV.space.spots.blackhole.distanceTo(DV.P.pos) / 1000), gear: DV.P.gear, mass: DV.gems.by('mass').got, alt: Math.round(DV.space.earthAlt ?? -1) }));
    const last = R.hole.log[R.hole.log.length - 1];
    if (!last || last.state !== s.state || last.mass !== s.mass) { R.hole.log.push({ t: +((Date.now() - t0) / 1000).toFixed(1), ...s }); await page.screenshot({ path: `${out}_h_${2 + shot++}_${s.state}.png` }); }
    if (s.mass && s.state === 'far' && s.alt < 20000) break;
    await page.waitForTimeout(250);
  }
  await page.keyboard.up('Shift'); await page.waitForTimeout(900);
  R.hole.end = await st(page); R.hole.card = await page.evaluate(() => document.getElementById('gemCard').innerText.replace(/\n+/g, ' | '));
  R.hole.homeD = await page.evaluate(() => { const h = DV.quest.spots.home; return Math.round(Math.hypot(DV.P.pos.x - h.x, DV.P.pos.z - h.z)); });
  await page.screenshot({ path: `${out}_h_9_back.png` });
  await page.waitForTimeout(3000); await page.screenshot({ path: `${out}_h_10_later.png` });
  await page.close();
}
if (parts.includes('earthcar')) {
  const page = await open('start=jet');
  await page.evaluate(() => { const h = DV.quest.spots.home, P = DV.P; let best = null; for (let i = 0; i < 300; i++) { const a = i * 2.4, r = 20 + i * 1.2, x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r, y = DV.terrain(x, z); if (y > 3 && (!best || Math.abs(DV.TO[1]) + Math.abs(DV.TO[2]) < best.s)) best = { x, z, s: Math.abs(DV.TO[1]) + Math.abs(DV.TO[2]) }; } DV.player.place(best.x, best.z); DV.player.setMode('walk'); P.grounded = true; P.vel.set(0, 0, 0); DV.save.car = 'car'; });
  await page.waitForTimeout(1200);
  R.earthcar = { before: await st(page) };
  await page.keyboard.press('6'); await page.waitForTimeout(1500);
  R.earthcar.in = await st(page);
  R.earthcar.car = await page.evaluate(() => { const v = DV.space.vehicles.find((c) => c.id === 'car'); return { world: v.world, ridden: !!v.ridden, visible: v.group.visible, d: +v.pos.distanceTo(DV.P.pos).toFixed(1), over: +(v.group.position.y - DV.terrain(v.group.position.x, v.group.position.z)).toFixed(2) }; });
  await page.screenshot({ path: `${out}_e_1_in.png` });
  const p0 = await page.evaluate(() => DV.P.pos.toArray());
  await page.keyboard.down('ArrowUp'); await page.keyboard.down('Shift'); await page.waitForTimeout(3000);
  R.earthcar.drive = { ...(await st(page)), moved: await page.evaluate((p0) => +Math.hypot(DV.P.pos.x - p0[0], DV.P.pos.z - p0[2]).toFixed(1), p0), kmh: await page.evaluate(() => Math.round(DV.P.speed * 3.6)) };
  await page.screenshot({ path: `${out}_e_2_drive.png` });
  await page.keyboard.press('Space'); await page.waitForTimeout(700); await page.screenshot({ path: `${out}_e_3_hop.png` });
  await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift');
  await page.keyboard.press('1'); await page.waitForTimeout(900); R.earthcar.out = await st(page);
  // beside it again: Space gets back in (the vehicles-nearby check on the Earth)
  await page.waitForTimeout(600); await page.keyboard.press('Space'); await page.waitForTimeout(900); R.earthcar.inAgain = await st(page);
  await page.screenshot({ path: `${out}_e_4_again.png` });
  await page.close();
}
console.log(JSON.stringify({ ...R, errs: errs.slice(0, 10) }));
await browser.close();
