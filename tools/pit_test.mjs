// The pit near the start: the drawn ground against the JavaScript one, a walk into it, a swim in and out, pictures.
//   node tools/pit_test.mjs <picture folder> [file] [parts: glsl,pics,walk,swim,time] [file to compare the frame time with]
import { chromium } from './pw_silent.mjs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { PIT, terrain, O, chooseOrigin } from '../src/world/terrain.js';
const [out, file = 'dist/pit_test.html', partsS = 'glsl,pics,walk,swim,time', before] = process.argv.slice(2), parts = partsS.split(',');
chooseOrigin();
const busy = () => { try { return +execSync('ps -axo comm= | grep -c ms-playwright').toString(); } catch { return 0; } };
while (busy() > 0) await new Promise((r) => setTimeout(r, 4000));
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const errs = [], R = { pit: PIT };
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const open = async (q, f = file) => {
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); page.on('pageerror', (e) => errs.push('pageerror ' + e.message.slice(0, 200)));
    await page.goto('file://' + path.resolve(f) + '?play&q=0&duck=plain&' + q);
    await page.waitForFunction(() => window.DV && document.body.classList.contains('g'), null, { timeout: 60000 });
    await page.waitForTimeout(800); return page;
  };
  const watch = (page, ms, body) => page.evaluate(([ms, body]) => new Promise((res) => { const f = new Function('return (' + body + ')')(), a = [], t0 = performance.now(); (function tick() { a.push([(performance.now() - t0) / 1000, ...f()]); if (performance.now() - t0 < ms) requestAnimationFrame(tick); else res(a); })(); }), [ms, body]);
  const ST = `() => { const P = DV.P; return [+Math.hypot(P.pos.x - ${PIT.x}, P.pos.z - ${PIT.z}).toFixed(2), +P.pos.y.toFixed(2), +(P.pos.y - DV.terrain(P.pos.x, P.pos.z)).toFixed(3), P.mode, P.grounded ? 1 : 0, +DV.gl.fx.exposure.toFixed(3)]; }`;

  if (parts.includes('glsl') || parts.includes('pics')) {
    const page = await open('start=sea');
    if (parts.includes('glsl')) {
      const pts = []; for (const d of [0, 5, 7, 9, 12.5, 15, 17, 18, 24, 29.9, 31, 60]) for (const t of [0.3, 2.4, 4.4]) pts.push([PIT.x + d * Math.cos(t), PIT.z + d * Math.sin(t)]);
      const g = await page.evaluate((pts) => {
        // the terrain's own vertex shader text, run once per point in a little WebGL of its own, the height read back as a float
        let m = null; DV.sea.group.traverse((o) => { if (!m && o.material && o.material.uniforms && o.material.uniforms.uLevel) m = o.material; });
        const vs = m.vertexShader, src = '#version 300 es\n' + vs.slice(0, vs.indexOf('out vec3 vWp;')) + `\nuniform vec2 uPts[${pts.length}]; layout(location = 0) out highp vec4 oC;\nvoid main() { vec2 xz = uPts[int(gl_FragCoord.x)]; TerrainOut t = terrainD(xz); oC = vec4(t.h, t.g, 1.); }`;
        const c = document.createElement('canvas').getContext('webgl2'); c.getExtension('EXT_color_buffer_float');
        const sh = (t, s) => { const o = c.createShader(t); c.shaderSource(o, s); c.compileShader(o); if (!c.getShaderParameter(o, c.COMPILE_STATUS)) throw new Error(c.getShaderInfoLog(o)); return o; };
        const p = c.createProgram(); c.attachShader(p, sh(c.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }')); c.attachShader(p, sh(c.FRAGMENT_SHADER, src)); c.linkProgram(p); c.useProgram(p);
        const tex = (w, h, d, u) => { const t = c.createTexture(); c.activeTexture(c.TEXTURE0 + u); c.bindTexture(c.TEXTURE_2D, t); c.texImage2D(c.TEXTURE_2D, 0, c.RGBA32F, w, h, 0, c.RGBA, c.FLOAT, d); c.texParameteri(c.TEXTURE_2D, c.TEXTURE_MIN_FILTER, c.NEAREST); c.texParameteri(c.TEXTURE_2D, c.TEXTURE_MAG_FILTER, c.NEAREST); return t; };
        const im = m.uniforms.uNoiseF.value.image; tex(im.width, im.height, im.data, 0); const t1 = tex(pts.length, 1, null, 1);
        c.bindFramebuffer(c.FRAMEBUFFER, c.createFramebuffer()); c.framebufferTexture2D(c.FRAMEBUFFER, c.COLOR_ATTACHMENT0, c.TEXTURE_2D, t1, 0);
        c.uniform1i(c.getUniformLocation(p, 'uNoiseF'), 0); const o = m.uniforms.uTerrOff.value; c.uniform2f(c.getUniformLocation(p, 'uTerrOff'), o.x, o.y); c.uniform2fv(c.getUniformLocation(p, 'uPts'), new Float32Array(pts.flat()));
        c.viewport(0, 0, pts.length, 1); c.drawArrays(c.TRIANGLES, 0, 3); const a = new Float32Array(pts.length * 4); c.readPixels(0, 0, pts.length, 1, c.RGBA, c.FLOAT, a);
        return pts.map((q, i) => { const h = DV.terrain(q[0], q[1]), T = DV.TO; return { js: h, glsl: a[i * 4], ds: Math.hypot(a[i * 4 + 1] - T[1], a[i * 4 + 2] - T[2]), sl: Math.hypot(T[1], T[2]) }; });
      }, pts);
      R.glsl = pts.map((p, i) => [+Math.hypot(p[0] - PIT.x, p[1] - PIT.z).toFixed(1), +g[i].js.toFixed(3), +g[i].glsl.toFixed(3), +(g[i].glsl - g[i].js).toExponential(1), +g[i].ds.toExponential(1), +g[i].sl.toFixed(1)]);
      R.worstHeightDiff = Math.max(...g.map((x) => Math.abs(x.js - x.glsl))); R.worstSlopeDiff = Math.max(...g.map((x) => x.ds));
      // what else is near: goals, set pieces, props, rings, kelp
      R.near = await page.evaluate(([X, Z]) => {
        const d = (x, z) => +Math.hypot(x - X, z - Z).toFixed(0), S = DV.quest.spots, D = DV.life.dbg; let props = 0; for (let i = 0; i < D.NC; i++) if (D.slotOn[i] && d(D.slotPos[i * 2], D.slotPos[i * 2 + 1]) < 32) props++;
        const rings = [], A = (DV.rings.data || DV.rings.mesh.geometry.attributes.iA.data.array); for (let o = 0; o < A.length; o += 12) if (A[o + 11] && d(A[o], A[o + 2]) < 36) rings.push([d(A[o], A[o + 2]), +A[o + 1].toFixed(0)]);
        return { spots: Object.fromEntries(['palms', 'boat', 'wings', 'jet'].map((k) => [k, { x: +S[k].x.toFixed(0), z: +S[k].z.toFixed(0), toPit: d(S[k].x, S[k].z) }])), pieces: DV.life.setPieces.map((s) => [s.kind, d(s.x, s.z)]), clustersWithin32: props, ringsIn36: rings, schools: Array.from({ length: D.schools.n }, (_, i) => [d(D.schools.data[i * 4], D.schools.data[i * 4 + 2]), +D.schools.data[i * 4 + 1].toFixed(0)]).filter((q) => q[0] < 45) };
      }, [PIT.x, PIT.z]);
    }
    if (parts.includes('pics')) {
      await page.addStyleTag({ content: '#hud, #toast, .bt, button { visibility: hidden !important; }' });
      const cam = async (n, pos, look, fov = 60) => { await page.evaluate(([pos, look, fov]) => { document.getElementById('hud').style.visibility = 'hidden'; DV.free = { pos, look, fov }; }, [pos, look, fov]); await page.waitForTimeout(2200); await page.screenshot({ path: `${out}/${n}.png` }); };
      const u = [-PIT.x, -PIT.z], l = Math.hypot(...u), a = (d) => [PIT.x + u[0] / l * d, PIT.z + u[1] / l * d], h = (d) => terrain(...a(d));
      { const p = a(58), q = a(0); await cam('1_from_40m', [p[0], h(58) + 2.2, p[1]], [q[0], PIT.top - 1, q[1]]); } // 40 m from the mouth's edge
      { const p = a(27), q = a(-6); await cam('2_rim', [p[0], h(27) + 5, p[1]], [q[0], PIT.top - 22, q[1]]); }
      { const p = a(5), q = a(-9); await cam('3_bottom_up', [p[0], h(5) + 2, p[1]], [q[0], PIT.top - 25, q[1]]); }
      // as the player sees it: the duck standing at the bottom
      await page.evaluate(([x, z]) => { DV.free = null; DV.player.place(x, z); DV.player.setMode('walk'); }, a(3)); await page.waitForTimeout(3000); await page.screenshot({ path: `${out}/4_bottom_duck.png` });
      R.duckAtBottom = await page.evaluate(new Function('return (' + ST + ')()'));
      R.stand = [];
      for (const d of [0, 4, 8, 10, 24]) { await page.evaluate(([x, z]) => DV.player.place(x, z), a(d)); R.stand.push([d, ...(await page.evaluate(new Function('return (' + ST + ')()')))]); await page.waitForTimeout(700); R.stand.push(['after 0.7 s', ...(await page.evaluate(new Function('return (' + ST + ')()')))]); }
      // from the start, as the game opens
      await page.evaluate(() => { DV.player.place(0, 0); DV.P.yaw = DV.P.cam.yaw = 0; }); await page.waitForTimeout(3000); await page.screenshot({ path: `${out}/5_from_start.png` });
      await page.evaluate(([x, z]) => { const s = DV.quest.spots.palms; DV.player.place(s.x - 5, s.z - 4); DV.P.yaw = DV.P.cam.yaw = Math.atan2(x - s.x, -(z - s.z)); }, [PIT.x, PIT.z]); await page.waitForTimeout(3000); await page.screenshot({ path: `${out}/6_from_feet.png` });
    }
    await page.close();
  }
  if (parts.includes('walk')) {
    for (const run of [false, true]) {
      const page = await open('start=sea');
      await page.evaluate(([x, z]) => { DV.player.place(0, 0); DV.P.yaw = DV.P.cam.yaw = Math.atan2(x, -z); }, [PIT.x, PIT.z]);
      await page.keyboard.down('ArrowUp'); if (run) await page.keyboard.down('Shift');
      const a = await watch(page, run ? 11000 : 20000, ST);
      const rim = a.find((x) => x[1] < PIT.r1), low = a.find((x) => x[2] < PIT.top - PIT.depth + 6 && x[5]), end = a[a.length - 1];
      R[run ? 'run' : 'walk'] = { rimAt: rim && +rim[0].toFixed(2), bottomAt: low && +low[0].toFixed(2), fall: rim && low && +(low[0] - rim[0]).toFixed(2), airborneFrames: a.filter((x) => x[1] < PIT.r1 && !x[5]).length, landed: low && low.slice(1), end: end.slice(1), worstUnderFloor: Math.min(...a.map((x) => x[3])), minExposure: Math.min(...a.map((x) => x[6])) };
      if (run) { await page.screenshot({ path: `${out}/7_after_fall.png` });
        // no webbed feet: can it get out? 12 s of running at the wall with jumps
        for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(1000); }
        R.climbOutOnFoot = await page.evaluate(new Function('return (' + ST + ')()')); }
      await page.keyboard.up('ArrowUp'); await page.keyboard.up('Shift'); await page.close();
    }
  }
  if (parts.includes('swim')) {
    const page = await open('start=swim');
    await page.evaluate(([x, z, y]) => { DV.player.setMode('swim'); DV.player.place(x + 4, z + 4, y); DV.P.vel.set(0, 0, 0); DV.P.pitch = -1.4; DV.P.yaw = DV.P.cam.yaw = 0; }, [PIT.x, PIT.z, PIT.top + 6]);
    await page.keyboard.down('Shift'); const dn = await watch(page, 3500, ST); await page.keyboard.up('Shift');
    await page.screenshot({ path: `${out}/8_swim_bottom.png` });
    const low = dn.reduce((m, x) => (x[2] < m[2] ? x : m)), first = dn.find((x) => x[2] < PIT.top - PIT.depth + 3);
    await page.evaluate(() => { DV.P.pitch = 1.4; }); await page.keyboard.down('Shift'); await page.waitForTimeout(100);
    const up = await watch(page, 5000, ST); await page.keyboard.up('Shift');
    const o = up.find((x) => x[2] > PIT.top);
    R.swim = { downIn: first && +first[0].toFixed(2), lowest: low, outIn: o && +o[0].toFixed(2), end: up[up.length - 1], modes: [...new Set([...dn, ...up].map((x) => x[4]))], minAboveFloor: Math.min(...dn.map((x) => x[3]), ...up.map((x) => x[3])) };
    await page.waitForTimeout(1500); R.swimExposureAfter = await page.evaluate(() => DV.gl.fx.exposure);
    await page.close();
  }
  if (parts.includes('time')) {
    R.time = {};
    const u = [-PIT.x, -PIT.z], l = Math.hypot(...u), p = [PIT.x + u[0] / l * 40, PIT.z + u[1] / l * 40];
    for (const f of [before, file, before, file]) if (f) {
      const page = await open('start=sea', f);
      const t = await page.evaluate(async ([p, X, Z]) => {
        DV.gl.st.fixed = true; DV.player.place(p[0], p[1]); DV.P.yaw = DV.P.cam.yaw = Math.atan2(X - p[0], -(Z - p[1]));
        await new Promise((r) => setTimeout(r, 1500)); DV.pause(true); const g = DV.renderer.getContext(), px = new Uint8Array(4), a = [];
        for (let i = 0; i < 150; i++) { const t0 = performance.now(); DV.step(1 / 60); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); a.push(performance.now() - t0); }
        a.sort((x, y) => x - y); return { p50: +a[75].toFixed(2), p90: +a[135].toFixed(2), size: DV.gl.st.W + 'x' + DV.gl.st.H };
      }, [p, PIT.x, PIT.z]);
      (R.time[f] ||= []).push(t); await page.close();
    }
  }
} catch (e) { R.failed = e.message.slice(0, 600); } finally { await browser.close(); }
R.errors = errs; console.log(JSON.stringify(R, null, 0).replace(/("\w+":)/g, '\n$1'));
