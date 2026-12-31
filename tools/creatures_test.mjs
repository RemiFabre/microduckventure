// The creatures: a group of each kind is visited (nearest cell), its feet checked against the ground, seen and kept in
// the list, a close picture and a player's view of each; then the menu's button and panel, a reload, and ?creatures=all.
//   node tools/creatures_test.mjs <out prefix> [file] [ids, comma separated: pictures of these only]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
const [out = '/tmp/creatures', file = 'dist/creatures_dev.html', only = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-audio-output'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })).newPage();
const R = { kinds: {}, errs: [] }, t0 = Date.now();
page.on('console', (m) => { if (m.type() === 'error') R.errs.push(m.text().slice(0, 600)); }); page.on('pageerror', (e) => R.errs.push('pageerror ' + e.message.slice(0, 300)));
await page.addInitScript(() => { window.said = []; addEventListener('DOMContentLoaded', () => { if (document.getElementById('toast')) new MutationObserver(() => { const t = document.getElementById('toast').innerText.replace(/\n+/g, ' | '); if (/creature/i.test(t) && !said.includes(t)) said.push(t); }).observe(document.getElementById('toast'), { childList: true, subtree: true }); }); });
const open = async (q) => {
  await page.goto('file://' + path.resolve(file) + '?play&q=0&duck=plain&start=jet&' + q);
  await page.waitForFunction(() => window.DV && DV.creatures && document.body.classList.contains('g'), null, { timeout: 90000 }); await page.waitForTimeout(800);
  await page.addStyleTag({ content: '#toast { opacity: 0 !important }' }); // (the words are counted, not photographed)
};
const btn = () => page.evaluate(() => { const b = document.getElementById('creaturesBtn'); return { text: b.textContent, shown: b.style.display !== 'none' }; });
try {
  await open(''); R.fresh = await btn();
  const ids = only ? only.split(',') : await page.evaluate(() => DV.creatures.list.map((c) => c.id));
  for (const id of ids) {
    // the hour held: noon, or the night for the night's creatures (src/game/daynight.js)
    await page.evaluate((id) => { const c = DV.creatures.list.find((q) => q.id === id); if (DV.time) DV.time(c && c.night ? 23 : 12, true); }, id); await page.waitForTimeout(400);
    // the duck on foot, 9 m from the first of the group, looking at it
    const at = await page.evaluate((id) => {
      const n = DV.creatures.nearest(id); if (!n) return null;
      const P = DV.P, c = DV.creatures.list.find((q) => q.id === id), D = c.shy > 5 ? 12 : 8; let best = null;
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, x = n.x + Math.sin(a) * D, z = n.z + Math.cos(a) * D, h = DV.terrain(x, z), s = Math.abs(h - DV.terrain(n.x, n.z)) + (h < 0.4 ? 99 : 0); if (!best || s < best.s) best = { s, x, z }; }
      DV.free = null; DV.player.place(best.x, best.z); DV.player.setMode('walk'); P.grounded = true; P.vel.set(0, 0, 0); P.yaw = P.cam.yaw = Math.atan2(n.x - best.x, -(n.z - best.z)); P.pitch = 0;
      return { far: Math.round(n.dist), n: n.n };
    }, id);
    if (!at) { R.kinds[id] = 'none found'; continue; }
    const seen = await page.waitForFunction((id) => DV.creatures.done(id), id, { timeout: 6000 }).then(() => true, () => false);
    await page.waitForTimeout(1500); await page.screenshot({ path: `${out}_${id}_play.png` });
    const info = await page.evaluate((id) => {
      const A = DV.creatures.uniforms.uA.value, B = DV.creatures.uniforms.uB.value, l = DV.creatures.pool.filter((o) => o.on && o.c.id === id), o = l[0]; if (!o) return null;
      const gaps = l.filter((q) => !(q.c.hop && q.amp > 0.02)).map((q) => +(A[q.slot * 4 + 1] - DV.terrain(q.x, q.z)).toFixed(3));
      // a close look: from the front, a little to its side, on the sunny side
      const s = o.c.size, r = { hedgehog: 2.2, rabbit: 2.2, crab: 2.4, lizard: 3.4, fennec: 3, penguin: 3.4, sheep: 4, walrus: 5.5, camel: 7.5, stag: 7.5, yeti: 8 }[id], a = o.yaw + 0.75, x = o.x + Math.sin(a) * r, z = o.z - Math.cos(a) * r, tall = { yeti: 3.4, camel: 2.6, stag: 3, walrus: 1.6, sheep: 1.2, penguin: 1.4, rabbit: 1, fennec: 1.2, lizard: 0.4, crab: 0.6, hedgehog: 0.5 }[id] * s;
      DV.free = { pos: [x, Math.max(o.y + tall * 0.75, DV.terrain(x, z) + 0.5), z], look: [o.x, o.y + tall * 0.48, o.z], fov: 42 };
      return { live: l.length, gaps, amp: +o.amp.toFixed(2) };
    }, id);
    await page.waitForTimeout(250); await page.screenshot({ path: `${out}_${id}.png` });
    if (id === 'yeti') { await page.evaluate(() => { const o = DV.creatures.pool.find((q) => q.on && q.c.id === 'yeti'), a = o.yaw - o.look; DV.free.pos = [o.x + Math.sin(o.yaw) * 6, o.y + 2.6, o.z - Math.cos(o.yaw) * 6]; }); await page.waitForTimeout(100); await page.screenshot({ path: `${out}_yeti_face.png` }); }
    R.kinds[id] = { ...at, seen, ...info };
    if (id === 'penguin') {
      await page.evaluate(() => { const l = DV.creatures.pool.filter((o) => o.on && o.c.id === 'penguin'), x = l.reduce((s, o) => s + o.x, 0) / l.length, z = l.reduce((s, o) => s + o.z, 0) / l.length, y = DV.terrain(x, z), a = DV.P.yaw + Math.PI + 0.6; DV.free = { pos: [x + Math.sin(a) * 11, Math.max(y, DV.terrain(x + Math.sin(a) * 11, z - Math.cos(a) * 11)) + 2.6, z - Math.cos(a) * 11], look: [x, y + 0.7, z], fov: 50 }; });
      await page.waitForTimeout(300); await page.screenshot({ path: `${out}_group.png` });
      R.cost = await page.evaluate(async () => {
        const c = DV.creatures, cam = DV.camera; let t = 0; const n = 2000, a = performance.now(); for (let i = 0; i < n; i++) c.update(1e-4, cam, {}); t = (performance.now() - a) / n;
        const info = DV.renderer.info, one = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        info.autoReset = false; info.reset(); DV.gl.frame(DV.scene, cam); /* (some of the game's own passes run one frame in two: the least of 8 frames each way) */ const least = () => { let n = 1e9, t = 1e9; for (let i = 0; i < 8; i++) { info.reset(); DV.gl.frame(DV.scene, cam); n = Math.min(n, info.render.calls); t = Math.min(t, info.render.triangles); } return [n, t]; }; const [w, tw] = least(); c.group.visible = false; const [wo, two] = least(); c.group.visible = true; info.autoReset = true; await one();
        return { live: c.live, msPerFrame: +t.toFixed(4), draws: w - wo, tris: tw - two };
      });
    }
  }
  if (only) { // the other cases: the duck walks into the group, a giant, under water, another world
    const st = () => page.evaluate(() => ({ live: DV.creatures.live, visible: DV.creatures.group.visible }));
    const at = () => page.evaluate((id) => DV.creatures.pool.filter((o) => o.on && o.c.id === id).map((o) => ({ d: +Math.hypot(o.x - DV.P.pos.x, o.z - DV.P.pos.z).toFixed(1), gap: +(o.y - DV.terrain(o.x, o.z)).toFixed(3), amp: +o.amp.toFixed(2) })), only.split(',')[0]);
    await page.evaluate(() => { DV.free = null; const P = DV.P, o = DV.creatures.pool.find((q) => q.on); P.yaw = P.cam.yaw = Math.atan2(o.x - P.pos.x, -(o.z - P.pos.z)); });
    R.before = await at(); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500); R.into = await at(); await page.screenshot({ path: out + '_into.png' }); await page.keyboard.up('ArrowUp');
    await page.evaluate(() => DV.player.setSize(40)); await page.waitForTimeout(3500); R.giant = { size: await page.evaluate(() => DV.P.size), group: await at() }; await page.screenshot({ path: out + '_giant.png' });
    await page.evaluate(() => DV.player.setSize(1)); await page.waitForTimeout(2500);
    await page.evaluate(() => { DV.player.place(0, 0, -20); DV.player.setMode('swim'); }); await page.waitForTimeout(500); R.sea = await st();
    await page.evaluate(() => DV.go('cheese')); await page.waitForTimeout(6000); R.world = { ...(await st()), id: await page.evaluate(() => DV.space.world && DV.space.world.id) };
    R.said = await page.evaluate(() => said);
  }
  if (!only) {
    // far from every one, and under the sea: nothing is drawn
    await page.evaluate(() => { DV.free = null; DV.player.place(0, 0, 900); DV.player.setMode('jet'); }); await page.waitForTimeout(500);
    R.high = await page.evaluate(() => ({ live: DV.creatures.live, visible: DV.creatures.group.visible }));
    await page.waitForTimeout(1500); R.said = await page.evaluate(() => said);
    await page.keyboard.press('Escape'); await page.waitForTimeout(600); R.menu = await btn(); await page.screenshot({ path: `${out}_menu.png` });
    await page.click('#creaturesBtn'); await page.waitForTimeout(300); await page.screenshot({ path: `${out}_panel.png` });
    R.panel = await page.evaluate(() => { const e = document.getElementById('creatures'); return { n: document.getElementById('creaturesN').textContent, rows: e.querySelectorAll('.trick').length, on: e.querySelectorAll('.trick.on').length }; });
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400); await page.screenshot({ path: `${out}_panel_phone.png` }); await page.setViewportSize({ width: 1280, height: 720 });
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); R.closed = await page.evaluate(() => !document.getElementById('creatures').classList.contains('on'));
    await open(''); R.reload = await btn();
    await page.evaluate(() => localStorage.clear()); await page.goto('about:blank');
    await open('creatures=all'); await page.waitForTimeout(1500); R.all = { ...(await btn()), said: await page.evaluate(() => said) };
  }
} catch (e) { R.errs.push('test: ' + e.message.slice(0, 400)); }
R.secs = Math.round((Date.now() - t0) / 1000); console.log(JSON.stringify(R, null, 1));
await browser.close();
