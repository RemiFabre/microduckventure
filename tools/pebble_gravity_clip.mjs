// The Pebble: one jump on foot filmed from the side, a fixed camera (the same in every build), the game stepped by hand
// (30 a second), silent. plan: 'plain' (one jump) or 'plain,drop' (a jump, then a jump with Down pressed at its top).
//   node tools/pebble_gravity_clip.mjs <file.html> <outdir> <plan> "<label>" [frames=330]
// Frames: <outdir>/f0000.png ... (640x360). The label sits at the top left of the picture.
import { chromium, SILENT_INIT } from './check/silent.mjs';
import { mkdirSync } from 'node:fs';
const [file, out, plan = 'plain', label = '', N = 330] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
await ctx.addInitScript({ path: SILENT_INIT });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
await page.goto('file://' + file + '?q=high&goto=pebble&play');
await page.waitForFunction(() => window.DV && DV.space && DV.space.world && DV.space.world.id === 'pebble', null, { timeout: 120000, polling: 250 });
await page.waitForTimeout(2500);
await page.keyboard.press('Digit1'); await page.waitForTimeout(600);
await page.addStyleTag({ content: `#hud, #ui, #toast { visibility: hidden !important; } #pgLab { position: fixed; left: 12px; top: 10px; z-index: 99; font: 800 17px/1.2 system-ui, sans-serif; color: #fff; text-shadow: 0 1px 4px #000c; } #pgT { position: fixed; left: 12px; top: 32px; z-index: 99; font: 700 14px/1.2 system-ui, sans-serif; color: #ffe9a8; text-shadow: 0 1px 4px #000c; font-variant-numeric: tabular-nums; }` });
await page.evaluate((label) => { const d = document.createElement('div'); d.id = 'pgLab'; d.textContent = label; document.body.appendChild(d); const t = document.createElement('div'); t.id = 'pgT'; document.body.appendChild(t); }, label);
// away from the scooter, then still; the camera 30 m to the side, looking at the duck and 10 m above it
await page.evaluate(() => { DV.pause(true); DV.player.setMode('walk'); DV.P.yaw += Math.PI / 2; DV.P.cam.yaw = DV.P.yaw; });
await page.keyboard.down('ArrowUp'); await page.evaluate(() => { for (let i = 0; i < 75; i++) DV.step(1 / 30); }); await page.keyboard.up('ArrowUp');
await page.evaluate(() => { for (let i = 0; i < 40; i++) DV.step(1 / 30);
  const P = DV.P, f = [Math.sin(P.yaw), -Math.cos(P.yaw)], r = [Math.cos(P.yaw), Math.sin(P.yaw)], o = P.pos.clone();
  window.__cam = { pos: [o.x + r[0] * 30 - f[0] * 4, o.y + 4, o.z + r[1] * 30 - f[1] * 4], look: [o.x, o.y + 9, o.z], fov: 52 };
  window.__y0 = o.y; window.__air = 0; window.__t = 0; });
const plans = plan.split(',');
let k = 0, wait = 15, state = 'wait', downNow = false;
for (let f = 0; f < +N; f++) {
  // the plan: wait 0.5 s, jump; after landing wait 0.7 s, the next jump
  if (state === 'wait' && --wait <= 0 && k < plans.length) { await page.keyboard.down('Space'); state = 'jump0'; }
  else if (state === 'jump0') { await page.keyboard.up('Space'); state = 'air'; }
  const s = await page.evaluate(() => { DV.free = __cam; DV.step(1 / 30); const P = DV.P; if (!P.grounded) __air += 1 / 30; return { g: !!P.grounded, vy: P.vel.y, h: P.pos.y - __y0 }; });
  if (state === 'air' && plans[k] === 'drop' && s.vy <= 0 && !s.g && !downNow) { await page.keyboard.down('ArrowDown'); downNow = true; }
  if (state === 'air' && s.g && f > 3) { if (downNow) { await page.keyboard.up('ArrowDown'); downNow = false; } k++; state = 'wait'; wait = 21; }
  await page.evaluate(([s, k, plans]) => { document.getElementById('pgT').textContent = (s.g ? 'on the ground' : 'in the air') + ' · ' + Math.max(0, s.h).toFixed(1) + ' m up' + (plans[k] === 'drop' && !s.g && s.vy < 0 ? ' · Down: drop' : ''); }, [s, k, plans]);
  await page.screenshot({ path: `${out}/f${String(f).padStart(4, '0')}.png` });
}
console.log('clip', plan, label, 'jumps done', k, 'errors', JSON.stringify(errs));
await browser.close();
