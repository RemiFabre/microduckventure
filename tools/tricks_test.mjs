import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = 'tricks', file = 'dist/tricks_test.html'] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const errs = [], R = {}, K = page.keyboard, t0 = Date.now();
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 300)));
await page.addInitScript(() => { window.said = []; addEventListener('DOMContentLoaded', () => { new MutationObserver(() => { const t = document.getElementById('toast').innerText.replace(/\n+/g, ' | '); if (t && t !== said[said.length - 1]) said.push(t); }).observe(document.getElementById('toast'), { childList: true }); }); });
const open = async (query) => {
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&' + query);
  await page.waitForFunction(() => window.DV && DV.tricks && document.body.classList.contains('g'), null, { timeout: 60000 }); await page.waitForTimeout(1200);
};
// (the menu's Tricks button left the first screen when the lists moved to the Lab and a game's own progress to the
// Journal: the count is the game's, and the list is opened from the Journal's Tricks tab, below)
const btn = () => page.evaluate(() => 'Tricks · ' + DV.tricks.count + ' of ' + DV.tricks.total); // (the Journal's own count is drawn when it opens)
const did = () => page.evaluate(() => DV.tricks.list.filter((t) => DV.tricks.done(t.id)).map((t) => t.id));
const until = (id, ms = 9000) => page.waitForFunction((id) => DV.tricks.done(id), id, { timeout: ms, polling: 'raf' }).then(() => true, () => false);
const wait = (fn, ms = 6000) => page.waitForFunction(fn, null, { timeout: ms, polling: 'raf' }).then(() => true, () => false);

await open('start=boat');
R.fresh = await btn(); R.fresh0 = await did();
// a 360 with the keys: boost, hop, hop again near the top, the helm held for one turn only
await K.down('Shift'); await page.waitForTimeout(500);
await K.press('Space'); await K.down('ArrowRight'); await page.waitForTimeout(350); await K.press('Space');
R.turned = await wait(() => DV.P.spin > 5.4, 3000); await K.up('ArrowRight'); R.spin360 = await until('spin360', 4000); await K.up('Shift');
R.after360 = await did(); await page.waitForTimeout(9000);
R.said = await page.evaluate(() => said); await page.screenshot({ path: `${out}_toast.png` });
await open(''); R.reload = { btn: await btn(), did: await did(), said: await page.evaluate(() => said.filter((t) => /New trick/.test(t))) };

// the ramp, flat out, then two hops in the air while spinning; the Freedom gem's third hop is lent for it
await page.evaluate(() => { DV.P.pow.hops = 3; });
await page.evaluate(() => { window.top_ = 0; (function f() { top_ = Math.max(top_, DV.P.pos.y); requestAnimationFrame(f); })(); });
// (a wave in front of the ramp can throw the boat off its line: up to three runs; launches: what ramps.js itself counted)
R.runs = [];
for (let i = 0; i < 3 && !R.ramp; i++) {
  await K.up('Shift'); await page.evaluate(() => DV.go('ramp')); await page.waitForTimeout(800); await K.down('Shift'); await K.down('ArrowUp');
  R.ramp = await until('ramp', 6500);
  R.runs.push(await page.evaluate(() => { const o = DV.gems.by('freedom'), r = DV.ramps.near(o.home.x, o.home.z), P = DV.P; return { launches: DV.ramps.st.launches, push: DV.ramps.st.push, along: Math.round((P.pos.x - r.x) * r.dx + (P.pos.z - r.z) * r.dz), across: Math.round(-(P.pos.x - r.x) * r.dz + (P.pos.z - r.z) * r.dx), y: +P.pos.y.toFixed(1), hops: P.pow.hops }; }));
}
await K.down('ArrowRight');
for (let i = 0; i < 3; i++) { await wait(() => DV.P.vel.y < -6, 3000); await K.press('Space'); await page.waitForTimeout(150); }
R.spin1080 = await until('spin1080', 4000); await K.up('ArrowRight'); await K.up('ArrowUp'); await K.up('Shift');
R.top = +(await page.evaluate(() => top_)).toFixed(1); R.afterRamp = await did();
// a wave: the boat is set down in the middle of one
await page.evaluate(() => { const s = DV.ramps.swells.filter((q) => q.h > 1.5).sort((a, b) => b.h - a.h)[0]; window.wave = !!s; if (s) DV.player.place(s.x + s.dx * s.a, s.z + s.dz * s.a, 0.7 + s.h); });
R.waveThere = await page.evaluate(() => wave); R.swell = await until('swell', 6000);
// the pictures, some done and some not
await page.waitForTimeout(500);
await K.press('Escape'); await page.waitForTimeout(700); await page.screenshot({ path: `${out}_menu_wide.png` });
await page.click('#jrnBtn'); await page.waitForTimeout(500); await page.click('.jr .tab[data-tab="tricks"]'); await page.waitForTimeout(400); await page.screenshot({ path: `${out}_panel_wide.png` });
R.wide = await page.evaluate(() => { const e = document.querySelector('.jr .body'), h = e.querySelector('h3, .head, b'); return { n: (document.querySelector('.jr .tab[data-tab="tricks"] b') || {}).textContent, rows: e.querySelectorAll('.row').length, on: e.querySelectorAll('.row.on').length, scroll: e.scrollHeight, seen: e.clientHeight }; });
await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => document.body.classList.add('t')); await page.waitForTimeout(500);
await page.screenshot({ path: `${out}_panel_phone.png` });
await page.evaluate(() => { for (const e of [document.querySelector('.jr'), document.querySelector('.jr .body')]) if (e) e.scrollTop = 1e5; }); await page.waitForTimeout(200); await page.screenshot({ path: `${out}_panel_phone_end.png` });
R.phone = await page.evaluate(() => { const e = document.querySelector('.jr .body'), r = e.querySelector('.row'); return { scroll: e.scrollHeight, seen: e.clientHeight, wide: e.scrollWidth, overflowX: e.scrollWidth > e.clientWidth + 1, rowFont: r ? getComputedStyle(r).fontSize : null }; });
await page.click('.jr .x'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}_menu_phone.png` });
await page.evaluate(() => document.body.classList.remove('t')); await page.setViewportSize({ width: 1280, height: 720 }); await page.click('#go'); await page.waitForTimeout(400);

// swimming and flying: set down in a good place, then the boost key
const from = async (id, start, x, y, z, pitch, ms) => {
  await page.evaluate(([start, x, y, z, pitch]) => { DV.start(start); const P = DV.P; DV.player.place(P.pos.x + x, P.pos.z + z, y); P.pitch = pitch; P.vel.set(0, 0, 0); }, [start, x, y, z, pitch]);
  await page.waitForTimeout(100); await K.down('Shift'); R[id] = await until(id, ms); await K.up('Shift'); await page.waitForTimeout(200); R['after_' + id] = (await did()).length;
};
await from('leap', 'swim', 0, -25, 0, 1.25, 6000);
await from('skim', 'sky', 0, 2, 0, 0, 5000);
await from('dive', 'sky', 0, 200, 0, -1.2, 6000);
await from('mach1', 'jet', 0, 600, 0, 0.3, 9000);
await from('orbital', 'space', 0, 60000, 0, 1.2, 9000);
// a whole trail: the duck is carried through each ring of the first trail there is
await page.evaluate(() => DV.start('swim')); await page.waitForTimeout(600);
R.trail = await page.evaluate(() => new Promise((res) => {
  const g = DV.rings.mesh.geometry.attributes; let a = DV.rings.data || null; if (!a) for (const k in g) if (g[k].data && g[k].data.stride === 12) a = g[k].data.array;
  const t = a && DV.rings.trails.find((q) => q.on && !q.fixed); if (!t) return res('no trail here');
  const per = a.length / 12 / DV.rings.trails.length; let i = 0, side = -1, n = 0;
  (function f() { if (DV.tricks.done('trail') || n++ > 200 || i >= t.f.n) return setTimeout(() => res(DV.tricks.done('trail')), 100); const o = (t.i * per + i) * 12; DV.P.pos.set(a[o] + side * a[o + 4], a[o + 1] + side * a[o + 5], a[o + 2] + side * a[o + 6]); DV.P.vel.set(0, 0, 0); if (side > 0) i++; side = -side; requestAnimationFrame(f); })();
}));
R.real = await did();
await page.evaluate(() => { for (const t of DV.tricks.list) DV.tricks.hit(t.id); }); R.all = await btn();
R.again = await page.evaluate(() => DV.tricks.hit('ramp'));
console.log(JSON.stringify({ ...R, secs: Math.round((Date.now() - t0) / 1000), errs: errs.slice(0, 8) }, null, 1));
await browser.close();
