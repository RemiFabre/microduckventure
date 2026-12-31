// The quick check (a few minutes): what every change and every player version must pass before it is listed.
//   node tools/check/check.mjs [--root <game folder>] [--file <built page>] [--ref <main's built page>] [--out <folder>]
//                  [--only chromium,firefox,webkit] [--steps newcomer,saves,walking,phone]
//                  [--spots flat,beach] [--max-kb 2000] [--json]
// Without --file it builds the game first (tools/build.mjs). With --ref (main's page) it also checks that a game
// saved in main loads in this build, and compares the size. Silent: every page gets silent-init.js first.
// Exit code 0 when nothing failed. Warnings do not fail. A summary is written to <out>/check.json.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium, firefox, webkit } from './silent.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(arg('root', path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..')));
const OUT = path.resolve(arg('out', path.join(os.tmpdir(), 'duckventure-check')));
const ONLY = arg('only', 'chromium,firefox,webkit').split(',');
const STEPS = arg('steps', 'newcomer,saves,walking,phone').split(',');   // a part of the check (CI runs the parts side by side)
const SPOTS = arg('spots', 'flat,beach').split(',');                     // which walks: on flat ground, up from the beach
const MAX = +arg('max-kb', 2000) * 1000, WARN = 0.9 * MAX, FEATURE = 40 * 1000;
mkdirSync(OUT, { recursive: true });

const R = { started: new Date().toISOString(), steps: [] };
const t0 = Date.now(), secs = () => +((Date.now() - t0) / 1000).toFixed(1);
function note(state, name, detail = '') {
  R.steps.push({ state, name, detail, at: secs() });
  console.log(`${state.padEnd(4)} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
}
const pass = (n, d) => note('PASS', n, d), fail = (n, d) => note('FAIL', n, d), warn = (n, d) => note('WARN', n, d);

// ---- 1. the page: built here or given
let file = arg('file');
let plain = null;
if (!file) {
  file = path.join(OUT, 'check.html'); plain = path.join(OUT, 'check_plain.html');
  try {
    execFileSync(process.execPath, ['tools/build.mjs', '--room', '--out', file, '--plain', plain], { cwd: ROOT, stdio: 'pipe' });
    pass('build', `${secs()} s`);
  } catch (e) { fail('build', String(e.stderr || e.message).slice(0, 400)); finish(); }
} else {
  file = path.resolve(file);
  if (file !== path.join(OUT, 'check.html')) copyFileSync(file, path.join(OUT, 'check.html'));
}
const ref = arg('ref') ? path.resolve(arg('ref')) : null;
if (ref) copyFileSync(ref, path.join(OUT, 'ref.html'));
// the game asks for version.txt beside it: an old date, so no "new version" button appears
writeFileSync(path.join(OUT, 'version.txt'), '2000-01-01T00:00:00Z\n');

// ---- 2. without a browser: size, one file, nothing private
const html = readFileSync(path.join(OUT, 'check.html'), 'utf8');
const bytes = statSync(path.join(OUT, 'check.html')).size;
R.bytes = bytes;
if (bytes > MAX) fail('size', `${(bytes / 1e6).toFixed(2)} MB, over the ${(MAX / 1e6).toFixed(1)} MB cap`);
else if (bytes > WARN) warn('size', `${(bytes / 1e6).toFixed(2)} MB, near the ${(MAX / 1e6).toFixed(1)} MB cap`);
else pass('size', `${(bytes / 1e6).toFixed(2)} MB`);
if (ref) {
  const d = bytes - statSync(ref).size; R.delta = d;
  (d > FEATURE ? warn : pass)('size against main', `${d >= 0 ? '+' : ''}${(d / 1000).toFixed(1)} kB (a feature may add 40 kB, a fix 10 kB)`);
}
const outside = [...html.matchAll(/<(?:script|link|img|iframe|audio|video|source)\b[^>]*\b(?:src|href)=["'](https?:)?\/\/[^"']+/gi)].map((m) => m[0].slice(0, 120));
outside.length ? fail('one file', outside.slice(0, 3)) : pass('one file', 'no outside script, style or picture');
// nothing private (generic: works for anyone; a maintainer may add their own word list with --private <file>)
const PRIV = [/\/Users\/[\w.-]+/, /\/home\/[\w.-]+\//, /[A-Z]:\\\\Users\\\\/, /\blocalhost:\d+/, /\b127\.0\.0\.1\b/, /file:\/\/\//,
  /\b[\w.+-]+@[\w-]+\.[\w.]+\b/, /\bhf_[A-Za-z0-9]{30,}/, /\bsk-[A-Za-z0-9-_]{20,}/, /\bgh[pousr]_[A-Za-z0-9]{30,}/];
const own = arg('private') && existsSync(arg('private')) ? readFileSync(arg('private'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean).map((w) => new RegExp(w, 'i')) : [];
const B64 = /^[A-Za-z0-9+/=]*$/;
const hits = [];
for (const text of [html, plain && existsSync(plain) ? readFileSync(plain, 'utf8') : '']) {
  for (const rx of [...PRIV, ...own]) {
    for (const m of text.matchAll(new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : rx.flags + 'g'))) {
      const a = text.slice(Math.max(0, m.index - 24), m.index), b = text.slice(m.index + m[0].length, m.index + m[0].length + 24);
      if (B64.test(a) && B64.test(b)) continue; // a chance match inside base64 data
      hits.push(text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 30).replace(/\s+/g, ' '));
      if (hits.length > 20) break;
    }
  }
}
// (an email-looking string inside minified code, like "three@0.188", is common: only real addresses fail)
const realHits = hits.filter((h) => !/@\d/.test(h));
realHits.length ? fail('nothing private', realHits.slice(0, 4)) : pass('nothing private', plain ? 'packed and plain page' : 'page');

// ---- 3. in browsers, through a small local server (the page sees an http address, like on the web)
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'check.html';
  const f = path.join(OUT, path.normalize(p));
  if (!f.startsWith(OUT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain', 'cache-control': 'no-store' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
// a Mac draws with its GPU; a machine without one (a CI runner) draws in software, which Chromium only allows when told
const GPU = os.platform() === 'darwin' && !process.env.CHECK_SOFTWARE ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const SOFTWARE = !GPU.includes('--use-angle=metal');
// drawn in software, every pixel costs: a smaller window, and phones at 1x
const VIEW = SOFTWARE ? { width: 800, height: 450 } : { width: 1280, height: 720 };
const FIREFOX_PREFS = { 'webgl.force-enabled': true, 'webgl.disabled': false };

function watch(page, store) {
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) store.errs.push(m.text().slice(0, 240)); });
  page.on('pageerror', (e) => store.errs.push('pageerror ' + e.message.slice(0, 240)));
  page.on('request', (q) => { const u = q.url(); if (!/^(data|blob):/.test(u) && !u.startsWith(ORIGIN)) store.outside.push(u.slice(0, 120)); });
}
const ready = async (page, ms = 120000) => {
  await page.waitForFunction(() => { const b = document.getElementById('go'); return (window.DV && b && !b.disabled && b.offsetParent) || /\be\b/.test(document.body.className); }, null, { timeout: ms });
  const failed = await page.evaluate(() => /\be\b/.test(document.body.className) && ((document.getElementById('status') || {}).textContent || 'failed'));
  if (failed) throw new Error('the game could not start: ' + String(failed).slice(0, 160));
};
const NO_WEBGL = /WebGL context could not be created|could not start/;
// a browser drawing without a graphics card (a CI runner) gets the game's notice first; a player presses "Got it"
async function soft(page, S) {
  const on = await page.evaluate(() => { const e = document.getElementById('soft'); return !!(e && e.offsetParent); }).catch(() => false);
  if (on) { S.soft = true; await page.click('#softOk').catch(() => {}); await page.waitForTimeout(200); }
  return on;
}
// press a button as a player would. Drawn in software (a CI runner) a frame can take seconds and the browser waits for
// the button to hold still, so there it gets 90 s; a failure says what stood on the button, with a picture
async function press(page, sel, name, tap = false) {
  const timeout = SOFTWARE ? 90000 : 30000;
  try { await (tap ? page.tap(sel, { timeout }) : page.click(sel, { timeout })); } catch (e) {
    const at = await page.evaluate((sel) => { const g = document.querySelector(sel), r = g.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { body: document.body.className, top: e ? (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className ? '.' + e.className : '')) : 'nothing', rect: [r.x, r.y, r.width, r.height].map(Math.round), opacity: getComputedStyle(g).opacity }; }, sel).catch(() => ({}));
    await page.screenshot({ path: path.join(OUT, `${name}_press.jpg`), type: 'jpeg', quality: 60 }).catch(() => {});
    throw new Error(`${sel} could not be pressed: ${e.message.split('\n')[0].slice(0, 80)}; ${JSON.stringify(at)}`);
  }
}
// how much the game's own picture holds, without the buttons over it: a PNG of the canvas (a blank or single-colour
// canvas is a few kB; the JPEG of the whole page was not a good measure, a blurred software picture with the buttons
// hidden is 7 kB as a JPEG)
async function canvasKB(page) {
  await page.evaluate(() => { const s = document.createElement('style'); s.id = '__noHud'; s.textContent = '#hud,#ui,#toast{visibility:hidden!important}'; document.head.appendChild(s); });
  const png = await page.locator('canvas#c').screenshot({ type: 'png', timeout: SOFTWARE ? 90000 : 30000 });
  await page.evaluate(() => document.getElementById('__noHud').remove());
  return Math.round(png.length / 1000);
}
const where = (page) => page.evaluate(() => { const p = DV.P.pos; return { x: p.x, y: p.y, z: p.z, kmh: Math.round(DV.P.speed * 3.6), mode: DV.P.mode, cls: document.body.className }; });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// a newcomer: the first screen, Dive in, Up held, then Escape must stop everything
async function newcomer(type, name, rm) {
  const S = { errs: [], outside: [] };
  const browser = await type.launch({ headless: true, args: name === 'chromium' ? GPU : undefined, firefoxUserPrefs: name === 'firefox' ? FIREFOX_PREFS : undefined });
  try {
    const ctx = await browser.newContext({ viewport: VIEW, reducedMotion: rm });
    const page = await ctx.newPage(); watch(page, S);
    const t = Date.now();
    await page.goto(`${ORIGIN}/check.html`);
    S.silent = await page.evaluate(() => window.__silent === true);
    await ready(page);
    S.readyS = +((Date.now() - t) / 1000).toFixed(1);
    await soft(page, S);
    await press(page, '#go', name);
    await page.waitForFunction(() => /\bg\b/.test(document.body.className), null, { timeout: 20000 });
    const a = await where(page);
    // drawn in software the game crawls (a few frames a second, each one capped), so how far the duck got in 6 s of
    // real time was luck: 0.4 to 1.7 m on GitHub's machines, against a 0.5 m mark. There it is stepped by hand, like the
    // walking test: one second of play in 30 frames of 1/30 s, with Up held.
    if (SOFTWARE) { await page.evaluate(() => DV.pause(true)); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(100); await page.evaluate(() => { for (let k = 0; k < 30; k++) DV.step(1 / 30); }); }
    else { await page.keyboard.down('ArrowUp'); await page.waitForTimeout(6000); }
    const b = await where(page); await page.keyboard.up('ArrowUp');
    if (SOFTWARE) await page.evaluate(() => DV.pause(false));
    S.moved = +dist(a, b).toFixed(1); S.kmh = b.kmh;
    const shot = await page.screenshot({ type: 'jpeg', quality: 60, path: path.join(OUT, `${name}_play.jpg`) });
    S.pictureKB = Math.round(shot.length / 1000); S.canvasKB = await canvasKB(page);
    await page.keyboard.press('Escape'); await page.waitForTimeout(600);
    const c = await where(page); await page.waitForTimeout(1500); const d = await where(page);
    S.pausedDrift = +dist(c, d).toFixed(3); S.pauseCls = d.cls;
  } catch (e) { S.errs.push('test: ' + e.message.split('\n')[0].slice(0, 240)); }
  await browser.close();
  const label = `${name}${rm === 'reduce' ? ' (reduced motion)' : ''}`;
  const bad = [];
  if (!S.silent) bad.push('not silent');
  if (S.errs.length) bad.push(`${S.errs.length} error(s): ${S.errs[0]}`);
  if (S.outside.length) bad.push(`asked outside: ${S.outside[0]}`);
  const span = SOFTWARE ? '1 s of play' : '6 s';
  if (!(S.moved > (S.soft && !SOFTWARE ? 0.5 : 2))) bad.push(`the duck barely moved (${S.moved} m in ${span})`);
  if (!(S.canvasKB > 30)) bad.push(`the picture looks blank (${S.canvasKB} kB as a PNG of the canvas)`);
  if (!(S.pausedDrift < 0.05)) bad.push(`Escape did not stop the duck (${S.pausedDrift} m in 1.5 s)`);
  if (SOFTWARE && S.errs.some((e) => NO_WEBGL.test(e))) { warn(`newcomer, ${label}`, 'not tested: this machine has no WebGL in this browser (no graphics card, no software fallback)'); R[label] = S; return; }
  (bad.length ? fail : pass)(`newcomer, ${label}`, bad.length ? bad.join('; ') : `ready in ${S.readyS} s, ${S.moved} m in ${span}, Escape stops it${S.soft || SOFTWARE ? ' (drawn without a graphics card: slow, speed means little)' : ''}`);
  R[label] = S;
}

// a game saved in main (or in this build, without --ref) comes back here
async function saves() {
  const S = { errs: [], outside: [] };
  const browser = await chromium.launch({ headless: true, args: GPU });
  try {
    const ctx = await browser.newContext({ viewport: VIEW });
    const old = await ctx.newPage(); watch(old, S);
    await old.goto(`${ORIGIN}/${ref ? 'ref' : 'check'}.html`); await ready(old); await soft(old, S);
    await old.click('#go', { timeout: SOFTWARE ? 90000 : 30000 }); await old.waitForTimeout(800);
    await old.evaluate(() => { DV.give('palms'); DV.rings.total = 12; DV.save.rings = 12; dispatchEvent(new Event('pagehide')); try { localStorage.setItem('duckventure.save.v1', JSON.stringify(DV.save)); } catch (e) {} });
    await old.waitForTimeout(1500);
    S.stored = await old.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('duckventure.')).length);
    await old.close();
    const page = await ctx.newPage(); watch(page, S);
    await page.goto(`${ORIGIN}/check.html`); await ready(page); await soft(page, S);
    await page.click('#go', { timeout: SOFTWARE ? 90000 : 30000 }); await page.waitForTimeout(1200);
    S.back = await page.evaluate(() => ({ got: Object.keys(DV.save.got || {}), rings: DV.save.rings }));
  } catch (e) { S.errs.push('test: ' + e.message.split('\n')[0].slice(0, 240)); }
  await browser.close();
  const ok = S.back && S.back.got.includes('palms') && S.back.rings === 12 && !S.errs.length;
  (ok ? pass : fail)(ref ? 'a game saved in main loads here' : 'a saved game comes back', ok ? `${S.stored} saved keys` : (S.errs[0] || JSON.stringify(S.back)));
  R.saves = S;
}

// on foot: flat ground and up from the beach, Up held; stuck = under 1 m in 2 s
async function walking() {
  const S = { errs: [], outside: [], walks: [] };
  const browser = await chromium.launch({ headless: true, args: GPU });
  try {
    // the walk measures where the duck goes, not how it looks: drawn in software, a small window makes it several times faster
    const page = await (await browser.newContext({ viewport: SOFTWARE ? { width: 320, height: 180 } : VIEW })).newPage(); watch(page, S);
    await page.goto(`${ORIGIN}/check.html?play&q=0&duck=plain&start=jet`);
    await page.waitForFunction(() => window.DV && DV.P && /\bg\b/.test(document.body.className), null, { timeout: 120000 });
    await page.evaluate(() => DV.go('home')); await page.waitForTimeout(3500);
    const spot = (lo, hi, g0, g1) => page.evaluate(([lo, hi, g0, g1]) => { const h = DV.quest.spots.home; for (let i = 1; i < 60000; i++) { const a = i * 2.39996, r = 4 * Math.sqrt(i), x = h.x + Math.sin(a) * r, z = h.z + Math.cos(a) * r, y = DV.terrain(x, z), g = Math.hypot(DV.TO[1], DV.TO[2]); if (y > lo && y < hi && g >= g0 && g <= g1) return { x, z, a: Math.atan2(DV.TO[1], -DV.TO[2]) }; } return null; }, [lo, hi, g0, g1]);
    for (const [name, k, box] of [['flat', 'flat', [3, 90, 0, 0.02]], ['up from the beach', 'beach', [-0.3, 0.3, 0.05, 9]]]) {
      if (!SPOTS.includes(k)) continue;
      const s = await spot(...box);
      if (!s) { S.walks.push({ name, skipped: 'no such spot' }); continue; }
      await page.evaluate(({ x, z, a }) => { DV.player.place(x, z); DV.player.setMode('walk'); DV.P.grounded = true; DV.P.pitch = 0; DV.P.yaw = DV.P.cam.yaw = a; DV.P.yawRate = 0; }, { ...s, a: name === 'flat' ? 0 : s.a });
      await page.waitForTimeout(300);
      // drawn in software the game crawls, so there it is stepped by hand: 15 frames of 1/30 s per half second
      if (SOFTWARE) await page.evaluate(() => DV.pause(true));
      await page.keyboard.down('ArrowUp');
      const T = [await where(page)]; let stuck = false;
      for (let i = 0; i < 8; i++) {
        if (SOFTWARE) await page.evaluate(() => { for (let k = 0; k < 15; k++) DV.step(1 / 30); }); else await page.waitForTimeout(500);
        T.push(await where(page)); if (T.length > 4 && dist(T.at(-1), T.at(-5)) < 1) stuck = true;
      }
      await page.keyboard.up('ArrowUp');
      if (SOFTWARE) await page.evaluate(() => DV.pause(false));
      S.walks.push({ name, moved: +dist(T[0], T.at(-1)).toFixed(1), stuck, mode: T.at(-1).mode });
    }
  } catch (e) { S.errs.push('test: ' + e.message.split('\n')[0].slice(0, 240)); }
  await browser.close();
  const bad = S.walks.filter((w) => w.stuck || w.moved < 3);
  const ok = !bad.length && !S.errs.length && S.walks.some((w) => w.moved);
  (ok ? pass : fail)('walking', ok ? S.walks.map((w) => `${w.name} ${w.moved ?? w.skipped} m`).join(', ') : (S.errs[0] || JSON.stringify(bad)));
  R.walking = S;
}

// a phone: portrait, touch, reduced motion
async function phone() {
  const S = { errs: [], outside: [] };
  const browser = await chromium.launch({ headless: true, args: GPU });
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SOFTWARE ? 1 : 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const page = await ctx.newPage(); watch(page, S);
    await page.goto(`${ORIGIN}/check.html`); await ready(page);
    if (await page.evaluate(() => { const e = document.getElementById('soft'); return !!(e && e.offsetParent); })) { S.soft = true; await press(page, '#softOk', 'phone', true); await page.waitForTimeout(200); }
    await press(page, '#go', 'phone', true);
    await page.waitForFunction(() => /\bg\b/.test(document.body.className), null, { timeout: 20000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ type: 'jpeg', quality: 60, path: path.join(OUT, 'phone_play.jpg') });
  } catch (e) { S.errs.push('test: ' + e.message.split('\n')[0].slice(0, 240)); }
  await browser.close();
  const bad = [...S.errs, ...S.outside.map((u) => 'asked outside: ' + u)];
  (bad.length ? fail : pass)('phone, portrait, touch', bad.length ? bad[0] : 'plays');
  R.phone = S;
}

const types = { chromium, firefox, webkit };
if (STEPS.includes('newcomer')) for (const [i, n] of ONLY.entries()) if (types[n]) await newcomer(types[n], n, i % 2 ? 'reduce' : 'no-preference');
if (ONLY.includes('chromium')) { if (STEPS.includes('saves')) await saves(); if (STEPS.includes('walking')) await walking(); if (STEPS.includes('phone')) await phone(); }
server.close();
finish();

function finish() {
  R.seconds = secs();
  R.failed = R.steps.filter((s) => s.state === 'FAIL').length;
  R.warned = R.steps.filter((s) => s.state === 'WARN').length;
  writeFileSync(path.join(OUT, 'check.json'), JSON.stringify(R, null, 1));
  console.log(`\n${R.failed ? 'FAILED' : 'PASSED'}: ${R.steps.length - R.failed - R.warned} passed, ${R.warned} warning(s), ${R.failed} failed, in ${R.seconds} s. Details: ${path.join(OUT, 'check.json')}`);
  process.exit(R.failed ? 1 : 0);
}
