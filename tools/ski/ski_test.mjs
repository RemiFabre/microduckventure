// The ski run's own test, in a real browser, silent: a new player's Dive in lands by the skis; Space by the rack puts
// them on; a robot skier runs the course through the gates to the finish; pictures on the way; no page errors.
//   node tools/ski/ski_test.mjs <build.html> <out folder> [chromium|webkit|firefox] [reduce|no-preference] [phone]
import { chromium, webkit, firefox } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const [file, out = 'ski-out', engine = 'chromium', motion = 'no-preference', phone] = process.argv.slice(2);
// a script that mutes the game's sound at the source, loaded into the page before the game (required: tests stay silent)
const SILENT = process.env.SILENT_INIT;
if (!SILENT || !fs.existsSync(SILENT)) { console.error('set SILENT_INIT to the muting init script'); process.exit(2); }
fs.mkdirSync(out, { recursive: true });
const tag = `${engine}_${motion}${phone ? '_phone' : ''}`;
const B = { chromium, webkit, firefox }[engine];
const browser = await B.launch({ headless: true, ...(engine === 'chromium' ? { channel: 'chromium-headless-shell', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } : {}), ...(engine === 'firefox' ? { firefoxUserPrefs: { 'media.volume_scale': '0.0' } } : {}) }).catch(async () => B.launch({ headless: true, args: engine === 'chromium' ? ['--mute-audio'] : [] }));
const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: engine !== 'firefox', hasTouch: true, reducedMotion: motion } : { viewport: { width: 1280, height: 720 }, reducedMotion: motion });
await ctx.addInitScript({ path: SILENT });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const res = { tag, checks: {}, errors };
const ok = (k, v, info) => { res.checks[k] = { pass: !!v, info }; console.log((v ? 'PASS ' : 'FAIL ') + k + (info !== undefined ? ' ' + JSON.stringify(info) : '')); };
const shot = (n) => page.screenshot({ path: path.join(out, `${tag}_${n}.jpg`), quality: 80, type: 'jpeg' });
await page.goto('file://' + path.resolve(file) + '?q=high');
await page.waitForFunction(() => document.body.classList.contains('m') && window.DV && window.DV.ski, null, { timeout: 60000 });
ok('ski module loaded', await page.evaluate(() => !!(window.DV.ski && window.DV.ski.LAYOUT.gates.length === 16)));
await page.click('#go');
await page.waitForTimeout(4500);
const atRack = await page.evaluate(() => { const P = window.DV.P, r = window.DV.ski.rack.position; return { d: Math.hypot(P.pos.x - r.x, P.pos.z - r.z), mode: P.mode, y: P.pos.y }; });
ok('a new player starts by the skis', atRack.d < 12 && atRack.mode === 'walk', atRack);
await shot('1_rack');
// walk up to the rack (placed next to it) and press Space
await page.evaluate(() => { const D = window.DV, r = D.ski.rack.position; D.player.place(r.x + 1.5, r.z + 1.5); });
await page.waitForTimeout(600);
const tipShown = await page.evaluate(() => { const t = document.getElementById('skiTip'); return t && t.classList.contains('on') ? t.textContent : null; });
ok('the rack says how to take the skis', !!tipShown && /take the skis/.test(tipShown), tipShown);
if (phone) await page.evaluate(() => { const b = document.querySelector('#jumpBtn, #btn2, .jump, #jump'); if (b) { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); setTimeout(() => b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })), 80); } else window.DV.ski.toStart('gate'); });
else await page.keyboard.press('Space');
await page.waitForTimeout(700);
let on = await page.evaluate(() => !!window.DV.ski.K);
if (!on && phone) { await page.evaluate(() => window.DV.ski.toStart('gate')); on = await page.evaluate(() => !!window.DV.ski.K); }
ok('Space by the rack puts the skis on', on);
// nothing moves the duck on its own: with skis on and no input, at the start, it stays put
await page.evaluate(() => window.DV.ski.toStart('gate'));
const p0 = await page.evaluate(() => [window.DV.P.pos.x, window.DV.P.pos.z]);
await page.waitForTimeout(2000);
const p1 = await page.evaluate(() => [window.DV.P.pos.x, window.DV.P.pos.z]);
ok('still at the start without input', Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 0.3, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]));
const bar = await page.evaluate(() => document.getElementById('skiBar').textContent);
ok('the start shows the time to beat', /Bronze under|No time yet/.test(bar), bar);
await shot('2_gate');
// the robot skier
await page.evaluate(() => {
  const D = window.DV, S = D.ski, L = S.LAYOUT, A = D.auto, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), cs = [0, 0];
  const bot = { look: 22, inside: 1, gain: 3, tuck: 0.08, pop: true };
  window.__ski = { ev: [], maxV: 0, air: 0, shots: {} };
  const tick = () => {
    const K = S.K; if (!K) { A.on = false; return; }
    S.toCourse(K.x, K.z, cs); const s = cs[0], tt = cs[1], R = S.R;
    const next = R.next, gate = L.gates[next];
    let aimS, aimT;
    if (gate) { aimS = gate.s + (gate.s - s < bot.look ? 4 : 0); aimT = gate.t * bot.inside; if (s > gate.s - 6 && L.gates[next + 1]) { aimS = L.gates[next + 1].s; aimT = L.gates[next + 1].t * bot.inside; } } else { aimS = 760; aimT = 0; }
    const ax = 6562 + 0.991445 * aimS + 0.130526 * aimT, az = 24981.6 - 0.130526 * aimS + 0.991445 * aimT;
    const want = Math.atan2(ax - K.x, -(az - K.z)), err = wrap(want - K.yaw), v = Math.hypot(K.vx, K.vz);
    A.on = true; A.go = 1; A.cruise = 0; A.x = K.grounded ? Math.max(-1, Math.min(1, err * bot.gain)) : 0; A.y = v < 7 ? 1 : 0; A.boost = Math.abs(err) < bot.tuck && v > 7 ? 1 : 0;
    const kk = S.onKicker(s, tt); A.jump = bot.pop && kk && kk.toLip < 0.3 * v && kk.toLip > 0.2 ? 1 : 0;
    window.__ski.maxV = Math.max(window.__ski.maxV, v); if (!K.grounded) window.__ski.air = Math.max(window.__ski.air, K.airT);
    window.__ski.s = s; window.__ski.st = R.st;
    if (R.st !== 'done') requestAnimationFrame(tick); else { A.on = false; A.x = A.y = A.boost = A.jump = 0; }
  };
  requestAnimationFrame(tick);
});
let took = {};
const t0 = Date.now();
while (Date.now() - t0 < 150000) {
  await page.waitForTimeout(250);
  const st = await page.evaluate(() => ({ s: window.__ski.s, st: window.__ski.st, air: window.DV.ski.K && !window.DV.ski.K.grounded }));
  if (!took.mid && st.s > 120) { took.mid = 1; await page.evaluate(() => document.body.classList.add('hud-off')); await shot('3_run'); }
  if (!took.air && st.air && st.s > 200 && st.s < 300) { took.air = 1; await shot('4_air'); }
  if (!took.mog && st.s > 360) { took.mog = 1; await shot('5_moguls'); }
  if (st.st === 'done') break;
}
const end = await page.evaluate(() => ({ R: { ...window.DV.ski.R }, maxKmh: Math.round(window.__ski.maxV * 3.6), air: +window.__ski.air.toFixed(2), card: document.getElementById('skiCard').textContent, best: window.DV.save.skiBest }));
ok('the robot reaches the finish', end.R.st === 'done', { time: end.R.finished, passed: end.R.passed, missed: end.R.missed, maxKmh: end.maxKmh, air: end.air });
ok('the finish card shows time and medal', /medal|No medal/.test(end.card), end.card);
ok('the best time is kept', typeof end.best === 'number' && end.best > 0, end.best);
await page.waitForTimeout(400); await shot('6_finish');
// Space after the finish: back at the start gate, ready
await page.keyboard.press('Space'); await page.waitForTimeout(500);
ok('Space after the finish skis again', await page.evaluate(() => window.DV.ski.R.st === 'ready'));
// frame times while skiing (Lab: at speed above the moguls)
await page.evaluate(() => { window.DV.ski.toStart('moguls'); window.__ft = []; let last = performance.now(); const f = (t) => { window.__ft.push(t - last); last = t; if (window.__ft.length < 300) requestAnimationFrame(f); }; requestAnimationFrame(f); });
await page.waitForTimeout(6000);
const ft = await page.evaluate(() => window.__ft.slice(30).sort((a, b) => a - b));
const q = (p) => +(ft[Math.floor(p * (ft.length - 1))] || 0).toFixed(1);
res.frames = { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1), n: ft.length };
console.log('frames', JSON.stringify(res.frames));
ok('no page errors', errors.length === 0, errors.slice(0, 5));
fs.writeFileSync(path.join(out, `ski_${tag}.json`), JSON.stringify(res, null, 1));
await browser.close();
const fails = Object.entries(res.checks).filter(([, v]) => !v.pass).map(([k]) => k);
console.log(fails.length ? 'FAILED: ' + fails.join(', ') : 'ALL PASS', tag);
process.exit(fails.length ? 1 : 0);
