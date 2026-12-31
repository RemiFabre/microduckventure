// ============================================================================
// Ski Run: a downhill ski race on the mountain under the highest snowy summit. A pair of skis waits on a rack by the
// start hut; take them, push out of the start gate, pass the 16 gates (a missed one costs 3 seconds), dodge the trees
// and rocks, ride the mogul field and the two kickers, and reach the finish as fast as you can. Your best time is kept,
// and a medal per time band: bronze, silver, gold.
//
//   const ski = createSki({ scene, player, duck, toast, save, store, touchUI, audio });
//   ski.pre(dt, I)     each frame before player.update: the rack's prompt, the restart key, the race's clock
//   ski.post(dt)       after duck.animate: the skier's pose, the skis under its feet, the snow spray
//   ski.dive()         the first Dive in of a new player: next to the skis, by the start hut
//   ski.toStart(what)  the version's shortcuts: 'rack', 'gate' (skis on, at the start gate), 'kicker', 'moguls'
//   ski.lab(lab)       its shortcuts in the game's Lab
// While the duck is on skis, P.ski is set and player.js hands the duck's movement to it (src/version/ski_phys.js).
// ============================================================================
import * as THREE from 'three';
import { terrain, O as TO } from '../world/terrain.js';
import { COURSE, toCourse, fromCourse, pisteH, pisteSlope as pisteSlopeAt } from './ski_course.js';
import { LAYOUT, bumps, onKicker, GATE_HALF, FINISH_S, RACK, HUT, READY } from './ski_layout.js';
import { newSkier, stepSkier, SKI } from './ski_phys.js';
import { patchWorld } from '../duck/duck.js';

const V3 = THREE.Vector3;
const MISS = 3;                                   // seconds for a missed gate
const BIG_AIR = 1;                                // seconds off for a popped jump landed clean
// the medals: set on runs of the physics (tools/ski/sim.mjs): a careful clean run makes bronze, a good one silver,
// gold needs tucks on the straights, early gentle turns and the kickers popped
export const MEDALS = [{ id: 'gold', name: 'Gold', t: 46, css: '#ffd34d' }, { id: 'silver', name: 'Silver', t: 50, css: '#d8e2ec' }, { id: 'bronze', name: 'Bronze', t: 57, css: '#d9905a' }];
const fmt = (t) => (t >= 60 ? Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0') : t.toFixed(2) + ' s');

export function createSki(ctx) {
  const { scene, player, duck, toast, save, store, touchUI, audio, rings, gems } = ctx;
  const P = player.P, STAND = player.STAND;
  const yawDown = Math.atan2(COURSE.ux, -COURSE.uz);
  const cs = [0, 0], xz = [0, 0], bo = [0, 0, 0];

  // ---- the ground the skis ride: the terrain (with the piste cut in), plus moguls and kickers
  function ground(x, z, o) {
    const h = terrain(x, z); o[0] = h; o[1] = TO[1]; o[2] = TO[2];
    toCourse(x, z, cs); bumps(cs[0], cs[1], bo);
    if (bo[0] !== 0 || bo[1] !== 0 || bo[2] !== 0) { o[0] += bo[0]; o[1] += bo[1] * COURSE.ux + bo[2] * -COURSE.uz; o[2] += bo[1] * COURSE.uz + bo[2] * COURSE.ux; }
    return o;
  }
  const kick = (x, z) => { toCourse(x, z, cs); return onKicker(cs[0], cs[1]); };
  const solids = [...LAYOUT.trees, ...LAYOUT.rocks, ...LAYOUT.edge];
  const hit = (x, z, above) => { for (const o of solids) { const ex = x - o.x, ez = z - o.z, rr = o.r + 0.5; if (ex * ex + ez * ez < rr * rr && above < o.h) return o; } return null; };
  const W = { ground, kick, hit, stand: STAND };

  // ---- what is seen
  const group = new THREE.Group(); group.name = 'ski'; scene.add(group);
  // diffuse only: under the game's strong sun a standard material's sheen turned every dark colour pale (green trees
  // read grey-blue, pure red read pink)
  // (and the world's air, patchWorld, measured an instanced mesh's pixels without the instance's own place: every tree,
  // rock and mogul was hazed as if it stood 26 km away, at the world's origin. Here the place counts the instance)
  const mat = (c, o = {}) => {
    const { roughness, metalness, ...rest } = o, m = patchWorld(new THREE.MeshLambertMaterial({ color: c, ...rest })), prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.vertexShader = sh.vertexShader.replace('vDvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;', '#ifdef USE_INSTANCING\nvDvWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvDvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif'); };
    m.customProgramCacheKey = () => 'dvworld-ski';
    return m;
  };
  const gp = [0, 0, 0];
  const at = (s, t, up = 0) => { fromCourse(s, t, xz); ground(xz[0], xz[1], gp); return new V3(xz[0], gp[0] + up, xz[1]); };
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S3 = new V3(), P3 = new V3(), E = new THREE.Euler();
  function instanced(geo, m, list, f) {
    const im = new THREE.InstancedMesh(geo, m, list.length); im.frustumCulled = false;
    list.forEach((o, i) => { f(o, P3, Q, S3); M4.compose(P3, Q, S3); im.setMatrixAt(i, M4); });
    im.instanceMatrix.needsUpdate = true; group.add(im); return im;
  }
  // pines: a trunk and three snowy tiers
  const pines = [...LAYOUT.trees, ...LAYOUT.edge];
  const pineAt = (o, p, q, s, y, sc) => { p.copy(at(o.s, o.t, y * o.h / 8)); q.setFromEuler(E.set(0, o.s * 1.7, 0)); s.set(sc, 1, sc).multiplyScalar(o.h / 8); };
  instanced(new THREE.CylinderGeometry(0.22, 0.32, 2.2, 6).translate(0, 1.1, 0), mat(0x5a3a22), pines, (o, p, q, s) => pineAt(o, p, q, s, 0, 1));
  const tierCol = [0x082a14, 0x0b371a, 0x104422];
  for (let k = 0; k < 3; k++) instanced(new THREE.ConeGeometry(2.3 - 0.55 * k, 3.4 - 0.4 * k, 7).translate(0, 1.7 - 0.2 * k, 0), mat(tierCol[k], { flatShading: true }), pines, (o, p, q, s) => pineAt(o, p, q, s, 1.6 + 1.9 * k, 1));
  instanced(new THREE.ConeGeometry(0.9, 1.3, 7).translate(0, 0.65, 0), mat(0xf2f6ff, { flatShading: true }), pines, (o, p, q, s) => pineAt(o, p, q, s, 6.9, 1));
  // rocks with snow on top
  instanced(new THREE.DodecahedronGeometry(1, 0).scale(1.15, 0.85, 1), mat(0x6c6f78, { flatShading: true }), LAYOUT.rocks, (o, p, q, s) => { p.copy(at(o.s, o.t, 0.25 * o.sc)); q.setFromEuler(E.set(0.3, o.s, 0.2)); s.setScalar(o.sc); });
  instanced(new THREE.SphereGeometry(1, 8, 5, 0, Math.PI * 2, 0, 1.0).scale(1.05, 0.55, 0.95), mat(0xf4f7ff), LAYOUT.rocks, (o, p, q, s) => { p.copy(at(o.s, o.t, 0.5 * o.sc)); q.setFromEuler(E.set(0.3, o.s, 0.2)); s.setScalar(o.sc); });
  // moguls: soft white domes (their shape is in ski_layout.bumps)
  // (the profile of ski_layout.bumps: H cos^2(pi d / 2R), a unit dome scaled to each mogul, tilted with the piste)
  const domePts = []; for (let i = 0; i <= 10; i++) { const d = i / 10, c = Math.cos(Math.PI * d / 2); domePts.push(new THREE.Vector2(Math.max(d, 1e-3), c * c)); }
  domePts.push(new THREE.Vector2(1, -0.3));
  instanced(new THREE.LatheGeometry(domePts.reverse(), 16), mat(0xdfe7f5, { roughness: 1 }), LAYOUT.moguls, (o, p, q, s) => { fromCourse(o.s, o.t, xz); p.set(xz[0], terrain(xz[0], xz[1]) - 0.02, xz[1]); q.setFromAxisAngle(new V3(-COURSE.uz, 0, COURSE.ux), -Math.atan(pisteSlopeAt(o.s))); s.set(o.R, o.H, o.R); });
  // kickers: a curved ramp of packed snow with a blue lip
  // (shaded so it reads against the snow: pale bands across its face, blue-grey sides)
  const kickGeo = (() => {
    const g = new THREE.BoxGeometry(1, 1, 1, 1, 1, 12), pa = g.attributes.position, nr = g.attributes.normal, col = [];
    for (let i = 0; i < pa.count; i++) {
      const u = pa.getZ(i) + 0.5, top = pa.getY(i) > 0, face = nr.getY(i) > 0.5;
      pa.setY(i, top ? Math.pow(u, LAYOUT.kickers[0].exp) : -0.6);
      if (face) { if (Math.round(u * 12) % 2) col.push(0.42, 0.56, 0.82); else col.push(0.24, 0.36, 0.66); } else col.push(0.12, 0.16, 0.26);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
  })();
  const kickMat = mat(0xffffff, { vertexColors: true }), lipMat = mat(0xff6a10, { emissive: 0x401400 });
  for (const k of LAYOUT.kickers) {
    const m = new THREE.Mesh(kickGeo, kickMat);
    const p0 = at(k.s - k.len / 2, k.t); m.position.copy(p0);
    m.quaternion.setFromAxisAngle(new V3(0, 1, 0), Math.atan2(COURSE.ux, COURSE.uz));
    // the ramp's scale: its length along the run, its width, its lip; tilted with the piste
    const sl = (pisteH(k.s - k.len) - pisteH(k.s)) / k.len; m.rotateX(Math.atan(sl));
    m.scale.set(k.wid, k.lip, k.len); group.add(m);
    // the lip: an orange edge on the ramp's own top (a child of the ramp, in its unit box)
    const lip = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.1 / k.lip, 0.3 / k.len), lipMat); lip.position.set(0, 1 - 0.04 / k.lip, 0.5 - 0.15 / k.len); m.add(lip);
  }
  // the gates: two poles with a panel each, red and blue in turn; the next one to pass glows a little
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 3, 6).translate(0, 1.5, 0), panelGeo = new THREE.BoxGeometry(1.25, 1.05, 0.04).translate(0, 2.3, 0);
  const gateLook = LAYOUT.gates.map((g, i) => {
    const col = i % 2 ? 0x1747d6 : 0xe0201c, m = mat(col, { emissive: col, emissiveIntensity: 0.25, roughness: 0.6 }), grp = new THREE.Group();
    for (const side of [-1, 1]) {
      const p = at(g.s, g.t + side * (GATE_HALF + 0.2));
      const pole = new THREE.Mesh(poleGeo, mat(0xf4f4f4)); pole.position.copy(p); grp.add(pole);
      const pan = new THREE.Mesh(panelGeo, m); pan.position.copy(p).add(new V3(-COURSE.uz, 0, COURSE.ux).multiplyScalar(side * 0.66));
      pan.rotation.y = Math.atan2(COURSE.ux, COURSE.uz) + Math.PI / 2 + Math.PI / 2; grp.add(pan);
    }
    group.add(grp); return { m, grp };
  });
  // orange safety nets along both edges of the piste, from the start gate to below the finish: they mark the line and
  // hold the skier on the piste (a bump into one costs speed: see step)
  const NET = COURSE.W - 1, netS0 = -2, netS1 = FINISH_S + 40;
  {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64; const c = cv.getContext('2d');
    c.strokeStyle = '#ff6a10'; c.lineWidth = 5; c.strokeRect(0, 0, 64, 64); c.lineWidth = 3; c.beginPath(); c.moveTo(32, 0); c.lineTo(32, 64); c.moveTo(0, 32); c.lineTo(64, 32); c.stroke();
    c.fillStyle = '#ff6a10'; c.fillRect(0, 0, 64, 9);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter;
    const netMat = mat(0xffffff, { map: tex, alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, emissive: 0x401000 });
    for (const side of [-1, 1]) {
      const n = Math.ceil((netS1 - netS0) / 2.5), pos = [], uv = [], idx = [];
      for (let i = 0; i <= n; i++) { const s = netS0 + (netS1 - netS0) * i / n, b = at(s, side * NET); pos.push(b.x, b.y + 0.05, b.z, b.x, b.y + 1.15, b.z); uv.push(s / 1.6, 0, s / 1.6, 1); if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, netMat); mesh.frustumCulled = false; group.add(mesh);
    }
    const posts = []; for (let s = netS0; s <= netS1; s += 10) for (const side of [-1, 1]) posts.push({ s, t: side * NET });
    instanced(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 5).translate(0, 0.65, 0), mat(0x3a3f48), posts, (o, p, q, sc) => { p.copy(at(o.s, o.t)); q.identity(); sc.set(1, 1, 1); });
  }
  // the start: a hut, the rack with the skis, the start gate's wand and banner; the finish: an arch and a fence
  const wood = mat(0x8a5a33), roof = mat(0x9b2c2c), white = mat(0xf2f4f8), dark = mat(0x23262d);
  const turnTo = (o) => { o.rotation.y = Math.atan2(COURSE.ux, COURSE.uz); return o; };
  { const h = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 4), wood); h.position.copy(at(HUT.s, HUT.t, 1.5)); turnTo(h); group.add(h);
    const r = new THREE.Mesh(new THREE.ConeGeometry(4.3, 2.2, 4), roof); r.position.copy(at(HUT.s, HUT.t, 4.1)); r.rotation.y = Math.atan2(COURSE.ux, COURSE.uz) + Math.PI / 4; group.add(r);
    const sn = new THREE.Mesh(new THREE.ConeGeometry(4.35, 0.6, 4), white); sn.position.copy(at(HUT.s, HUT.t, 4.95)); sn.rotation.y = r.rotation.y; group.add(sn); }
  const rack = new THREE.Group(); rack.position.copy(at(RACK.s, RACK.t)); turnTo(rack); group.add(rack);
  { const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.12), wood); bar.position.y = 1.3; rack.add(bar);
    for (const x of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), wood); leg.position.set(x, 0.7, 0); rack.add(leg); } }
  // the skis themselves (on the rack until taken; then under the duck's feet)
  const skiMat = mat(0xff7a1a, { roughness: 0.45, emissive: 0x401800 }), skiGeo = (() => {
    const g = new THREE.BoxGeometry(0.13, 0.035, 1.75, 1, 1, 6), pa = g.attributes.position;
    for (let i = 0; i < pa.count; i++) { const z = pa.getZ(i); if (z < -0.6) pa.setY(i, pa.getY(i) + Math.pow((-z - 0.6) / 0.275, 2) * 0.09); }
    g.computeVertexNormals(); return g;
  })();
  const skis = [new THREE.Mesh(skiGeo, skiMat), new THREE.Mesh(skiGeo, skiMat)];
  const onRack = () => { skis.forEach((m, i) => { rack.add(m); m.position.set(-0.35 + 0.7 * i, 0.95, 0.1); m.rotation.set(Math.PI / 2 - 0.2, 0, 0); }); };
  onRack();
  const glow = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.45, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0.55, depthWrite: false }));
  glow.position.copy(at(RACK.s, RACK.t, 0.08)); group.add(glow);
  const banner = (s, text, col) => {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96; const c = cv.getContext('2d');
    c.fillStyle = col; c.fillRect(0, 0, 512, 96); c.fillStyle = '#fff'; c.font = 'bold 58px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 256, 52);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const g = new THREE.Group(), w = 14;
    for (const side of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5, 0.35), dark); p.position.copy(at(s, side * w / 2, 2.5)); g.add(p); }
    // two faces back to back, so the word reads from above and from below
    for (const back of [0, 1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.2), new THREE.MeshBasicMaterial({ map: tex })); b.position.copy(at(s, 0, 5)); b.rotation.y = Math.atan2(COURSE.ux, COURSE.uz) + Math.PI * (back ? 0 : 1); g.add(b); }
    group.add(g); return g;
  };
  banner(0, 'START', '#1f5fd6'); banner(FINISH_S, 'FINISH', '#d63a2a');
  const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4, 6).rotateZ(Math.PI / 2), mat(0xffd34d, { emissive: 0x403000 }));
  wand.position.copy(at(0, 0, 0.7)); turnTo(wand); group.add(wand);
  // snow spray from the skis: a small pool of flakes
  const NS = 160, sprayPos = new Float32Array(NS * 3), sprayVel = new Float32Array(NS * 3), sprayLife = new Float32Array(NS);
  const sprayGeo = new THREE.BufferGeometry(); sprayGeo.setAttribute('position', new THREE.BufferAttribute(sprayPos, 3));
  const spray = new THREE.Points(sprayGeo, new THREE.PointsMaterial({ color: 0xf6f9ff, size: 0.16, transparent: true, opacity: 0.9, depthWrite: false }));
  spray.frustumCulled = false; group.add(spray); let sprayI = 0;
  for (let i = 0; i < NS; i++) sprayPos[i * 3 + 1] = -1e4;

  // ---- the screen: a race bar at the top, a card at the finish, a prompt by the rack, two buttons while skiing
  const css = document.createElement('style');
  css.textContent = `
#skiBar{position:fixed;left:50%;top:max(12px,env(safe-area-inset-top));transform:translateX(-50%);display:none;gap:14px;align-items:baseline;padding:7px 16px;border-radius:14px;background:rgba(10,20,40,.55);color:#fff;font:600 15px system-ui,sans-serif;z-index:30;pointer-events:none;white-space:nowrap}
#skiBar.on{display:flex}#skiBar b{font-size:24px;font-variant-numeric:tabular-nums;letter-spacing:.5px}#skiBar i{font-style:normal;opacity:.8;font-size:13px}
#skiBar .pen{color:#ff9a7a}#skiBar .ok{color:#9be7a1}
#skiCard{position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);display:none;min-width:260px;max-width:88vw;padding:18px 22px;border-radius:18px;background:rgba(12,22,44,.86);color:#fff;font:15px system-ui,sans-serif;text-align:center;z-index:40}
#skiCard.on{display:block}#skiCard h2{margin:0 0 4px;font-size:30px}#skiCard .med{font-size:22px;font-weight:700;margin:6px 0}#skiCard p{margin:5px 0;opacity:.92}
#skiCard button,#skiBtns button{font:600 15px system-ui,sans-serif;border:0;border-radius:12px;padding:10px 16px;margin:8px 5px 0;background:#2f6be8;color:#fff;cursor:pointer}
#skiCard button.plain{background:rgba(255,255,255,.16)}#skiBtns button,#skiBtns button.plain{background:rgba(10,20,40,.6);border:1px solid rgba(255,255,255,.35)}
#skiBtns{position:fixed;right:max(12px,env(safe-area-inset-right));top:max(72px,calc(env(safe-area-inset-top) + 62px));display:none;flex-direction:column;z-index:31}
#skiBtns.on{display:flex}#skiBtns button{margin:0 0 8px;padding:8px 12px;font-size:14px}
#skiTip{position:fixed;left:50%;bottom:max(130px,calc(env(safe-area-inset-bottom) + 120px));transform:translateX(-50%);display:none;padding:9px 16px;border-radius:14px;background:rgba(10,20,40,.62);color:#fff;font:600 16px system-ui,sans-serif;z-index:30;pointer-events:none;text-align:center;max-width:90vw}
#skiTip.on{display:block}#skiTip small{display:block;font-weight:400;font-size:13px;opacity:.85;margin-top:3px}
body.m #skiBar,body.m #skiBtns,body.m #skiTip,body.m #skiCard{display:none}
body.skiing #goal,body.skiing #gems,body.skiing #arrow,body.skiing #arrowD,body.skiing #spd,body.skiing #gearM,body.skiing #gearTip,body.skiing #ride,body.skiing #raceChip{visibility:hidden!important}`;
  document.head.appendChild(css);
  const el = (tag, id, parent = document.body) => { const e = document.createElement(tag); if (id) e.id = id; parent.appendChild(e); return e; };
  const bar = el('div', 'skiBar'), bTime = el('b', null, bar), bGates = el('span', null, bar), bPen = el('span', null, bar), bInfo = el('i', null, bar);
  const card = el('div', 'skiCard'), tip = el('div', 'skiTip');
  const btns = el('div', 'skiBtns'), bRestart = el('button', null, btns), bOff = el('button', null, btns);
  bRestart.textContent = '↺ Restart'; bOff.textContent = 'Skis off'; bOff.className = 'plain';
  const say = (e, title, sub) => { e.textContent = ''; e.appendChild(document.createTextNode(title)); if (sub) { const s = document.createElement('small'); s.textContent = sub; e.appendChild(s); } };
  const keys = () => touchUI()
    ? ['Thumb left and right: turn (gentle turns keep your speed)', 'Tap the stick again: tuck · pull back: slow down', 'JUMP: hop · at a kicker\'s lip: a big jump']
    : ['Left and right: turn (gentle turns keep your speed)', 'Shift or Up: tuck · Down: snowplough', 'Space: hop · at a kicker\'s lip: a big jump · R: restart'];

  // ---- the race
  const R = { on: false, st: 'off', t: 0, pen: 0, bonus: 0, next: 0, passed: 0, missed: 0, finished: null, toldKeys: false };
  let K = null, cardFor = null, nearRack = false, tipT = 0;
  const best = () => (typeof save.skiBest === 'number' && save.skiBest > 0 ? save.skiBest : null);
  const medalOf = (t) => MEDALS.find((m) => t <= m.t) || null;
  const nextMedal = (t) => { const ms = [...MEDALS].reverse(); for (const m of ms) if (t == null || t > m.t) return m; return null; };
  function targets() {
    const b = best(), nm = nextMedal(b);
    return (b ? 'Best ' + fmt(b) + (medalOf(b) ? ' · ' + medalOf(b).name : '') : 'No time yet') + (nm ? ' · ' + nm.name + ' under ' + fmt(nm.t) : ' · Every medal won');
  }
  function showBar() {
    bar.classList.add('on');
    bTime.textContent = R.st === 'run' || R.st === 'done' ? fmt(R.t + R.pen - R.bonus) : '0.00 s';
    bGates.textContent = 'Gates ' + R.passed + '/' + LAYOUT.gates.length;
    bPen.textContent = R.pen ? '+' + R.pen + ' s' : R.bonus ? '−' + R.bonus + ' s' : '';
    bPen.className = R.pen ? 'pen' : 'ok';
    bInfo.textContent = R.st === 'ready' ? targets() : Math.round(Math.hypot(P.vel.x, P.vel.z) * 3.6) + ' km/h';
  }
  function hideCard() { card.classList.remove('on'); cardFor = null; }
  function showCard(total) {
    card.textContent = ''; card.classList.add('on'); cardFor = R.finished;
    const h = el('h2', null, card); h.textContent = fmt(total);
    const m = medalOf(total), med = el('div', null, card); med.className = 'med';
    med.textContent = m ? m.name + ' medal' : 'No medal this time'; med.style.color = m ? m.css : '#cfd6e2';
    const p1 = el('p', null, card); p1.textContent = 'Gates ' + R.passed + '/' + LAYOUT.gates.length + (R.missed ? ' · ' + R.missed + ' missed: +' + R.pen + ' s' : ' · all clean') + (R.bonus ? ' · big air −' + R.bonus + ' s' : '');
    const p2 = el('p', null, card); p2.textContent = targets();
    const again = el('button', null, card); again.textContent = touchUI() ? 'Ski again' : 'Ski again (Space)'; again.onclick = () => toStart('gate');
    const off = el('button', null, card); off.textContent = 'Skis off'; off.className = 'plain'; off.onclick = () => { hideCard(); skisOff(); };
  }
  function skisOn(atGate) {
    hideCard();
    K = newSkier(P.pos.x, P.pos.y, P.pos.z, P.yaw);
    if (atGate) { fromCourse(READY.s, READY.t, xz); ground(xz[0], xz[1], gp); K.x = xz[0]; K.z = xz[1]; K.y = gp[0] + STAND; K.yaw = yawDown; }
    player.setMode('walk'); P.ski = step; P.grounded = true;
    skis.forEach((m) => group.add(m)); glow.visible = false;
    R.on = true; R.st = 'ready'; R.t = R.pen = R.bonus = 0; R.next = 0; R.passed = R.missed = 0; R.finished = null;
    gateLook.forEach((g) => g.m.emissiveIntensity = 0.25);
    sync(); btns.classList.add('on');
    if (!R.toldKeys || atGate !== 'quiet') { const k = keys(); say(tip, k[0], k[1] + ' · ' + k[2]); tip.classList.add('on'); tipT = 7; R.toldKeys = true; }
  }
  function skisOff(moved) {
    if (!K) return;
    P.ski = null; K = null; R.on = false; R.st = 'off'; onRack(); glow.visible = true;
    bar.classList.remove('on'); btns.classList.remove('on'); tip.classList.remove('on'); hideCard();
    if (!moved) { P.vel.set(0, 0, 0); P.grounded = false; }
  }
  bRestart.onclick = () => toStart('gate');
  bOff.onclick = () => skisOff(false);
  function sync() { P.pos.set(K.x, K.y, K.z); P.vel.set(K.vx, K.vy, K.vz); P.yaw = K.yaw; }
  function finish() {
    const total = Math.round((R.t + R.pen - R.bonus) * 100) / 100;
    R.st = 'done'; R.finished = total;
    const b = best(), isBest = !b || total < b;
    if (isBest) { save.skiBest = total; const m = medalOf(total); if (m) save.skiMedal = m.id; store(save); }
    try { audio.pickup && audio.pickup(); } catch {}
    showCard(total);
    if (isBest && b) toast('New best time', fmt(total) + ' (was ' + fmt(b) + ')', 3000);
  }
  // in player.update, in place of the walk: the skis move the duck
  function step(dt, I) {
    if (!K) { P.ski = null; return; }
    const was = toCourse(K.x, K.z, [0, 0])[0];
    stepSkier(K, I, dt, W);
    sync();
    P.yawRate = K.yawRate; P.grounded = K.grounded; P.speed = Math.hypot(K.vx, K.vz); P.top = 34; P.moving = P.speed > 0.5 ? 1 : 0; P.turn = 0; P.hover = false;
    toCourse(K.x, K.z, cs); let s = cs[0], t = cs[1];
    // the nets: back onto the piste, slower
    if (s > netS0 && s < netS1 && Math.abs(t) > NET - 0.5 && Math.abs(t) < NET + 1.5 && K.y - pisteH(s) < 1.6) {
      const sg = Math.sign(t), rx = -COURSE.uz, rz = COURSE.ux, vt = K.vx * rx + K.vz * rz;
      if (vt * sg > 0) { const k = vt * sg; K.vx -= rx * sg * k * 1.35; K.vz -= rz * sg * k * 1.35; K.vx *= 0.82; K.vz *= 0.82; if (k > 4) toast('Into the net', 'Keep between the orange nets', 1300); }
      t = sg * (NET - 0.5); fromCourse(s, t, xz); K.x = xz[0]; K.z = xz[1]; sync();
    }
    // the race's lines: the start gate starts the clock, each gate is passed or missed, the finish stops it
    if (R.st === 'ready' && was < 0 && s >= 0) { R.st = 'run'; R.t = 0; try { audio.boostKick && audio.boostKick(); } catch {} tip.classList.remove('on'); }
    if (R.st === 'run') {
      while (R.next < LAYOUT.gates.length && s >= LAYOUT.gates[R.next].s) {
        const g = LAYOUT.gates[R.next], ok = Math.abs(t - g.t) <= GATE_HALF;
        if (ok) { R.passed++; try { audio.ring && audio.ring(); } catch {} } else { R.missed++; R.pen += MISS; toast('Missed gate', '+' + MISS + ' s', 1400); }
        gateLook[R.next].m.emissiveIntensity = ok ? 0.1 : 0.02; R.next++;
      }
      if (R.next < LAYOUT.gates.length) gateLook[R.next].m.emissiveIntensity = 0.7 + 0.3 * Math.sin(performance.now() / 160);
      if (s >= FINISH_S) finish();
      else if (Math.abs(t) > COURSE.W + COURSE.WB + 18 || s < -COURSE.before - 20) { toast('Off the course', 'Back to the start gate', 2000); toStart('gate', 'quiet'); }
    }
    for (const e of K.ev) {
      if (e === 'crash') { toast('Ouch!', 'Up again in a moment', 1300); try { audio.squash && audio.squash(); } catch {} }
      else if (e === 'bigair' && R.st === 'run') { R.bonus += BIG_AIR; toast('Big air!', '−' + BIG_AIR + ' s', 1500); }
      else if (e === 'wobble') toast('Wobbly landing', 'Land with your skis along the way you fly', 1600);
      else if (e === 'pop') try { audio.boing && audio.boing(); } catch {}
    }
    K.ev.length = 0;
  }
  // the ski area (the hut, the piste, the run-out): the game's own goal line, arrow and gear meter step aside, and its
  // first-minute guide waits (main.js asks holdsGuide)
  let inArea = false, warmed = false;
  const camMine = { p: 0, d: 1, u: 0 };   // what the skis add to the camera (P.cam.fx), taken back off the piste
  const holdsGuide = () => inArea;
  // the picture on the piste: a screen full of sunlit snow made the game's bloom a white veil over everything (pure red
  // read pink): on the piste the bloom and the exposure ease off, so the snow keeps its lines and the trees their green
  const lookK = { bloom: 0.45, exposure: 0.88 };
  let lookT = 0;
  function look(fx) { lookT += ((inArea ? 1 : 0) - lookT) * 0.05; if (lookT < 0.001) return; fx.bloom *= 1 - (1 - lookK.bloom) * lookT; fx.exposure *= 1 - (1 - lookK.exposure) * lookT; }
  // ---- each frame, before player.update
  function pre(dt, I) {
    // a head start on the course's shaders, once (they were built on first sight: frames up to 27 ms on a phone profile)
    if (!warmed && window.DV && window.DV.renderer) { warmed = true; try { const D = window.DV; if (D.renderer.compileAsync) D.renderer.compileAsync(group, D.camera, D.scene).catch(() => {}); } catch {} }
    toCourse(P.pos.x, P.pos.z, cs);
    const area = !!K || (cs[0] > -COURSE.before - 25 && cs[0] < COURSE.L + COURSE.after + 30 && Math.abs(cs[1]) < COURSE.W + COURSE.WB + 15 && P.pos.y < pisteH(cs[0]) + 60);
    if (area !== inArea) {
      inArea = area; document.body.classList.toggle('skiing', area);
      // the game's ring trail and the gems' beams would cross the race's view: hidden on the piste
      try { if (rings && rings.mesh) rings.mesh.material.visible = !area; } catch {}
      try { if (gems && gems.items) for (const o of gems.items) if (o.beam) o.beam.material.visible = !area; } catch {}
    }
    // the chase camera on skis: a little closer and lower, tilted down the slope to show the next gates
    { const fx = P.cam.fx, want = K ? { p: -0.02 - 0.45 * Math.atan(pisteSlopeAt(Math.max(0, cs[0]))), d: 0.86, u: -0.25 } : { p: 0, d: 1, u: 0 };
      const k = 1 - Math.exp(-3 * dt), dp = (want.p - camMine.p) * k, dd = (want.d - camMine.d) * k, du = (want.u - camMine.u) * k;
      fx.pitch += dp; fx.dist *= (camMine.d + dd) / camMine.d; fx.up += du; camMine.p += dp; camMine.d += dd; camMine.u += du; }
    if (tipT > 0) { tipT -= dt; if (tipT <= 0) tip.classList.remove('on'); }
    if (R.st === 'run') R.t += dt;
    if (!K) {
      // the rack: walk up to it on foot and take the skis
      const d = Math.hypot(P.pos.x - rack.position.x, P.pos.z - rack.position.z);
      const can = d < 4 && P.mode === 'walk' && P.size < 1.5 && !P.veh;
      if (can !== nearRack) { nearRack = can; if (can) { say(tip, touchUI() ? 'JUMP: take the skis' : 'Space: take the skis', 'A ski race down the mountain: 16 gates, a timer, medals'); tip.classList.add('on'); tipT = 0; } else if (!R.on) tip.classList.remove('on'); }
      glow.material.opacity = 0.35 + 0.25 * Math.sin(performance.now() / 300);
      if (can && I.jump) { I.jump = 0; skisOn(false); }
      return;
    }
    // another vehicle chosen, a giant, or the duck taken somewhere else (a shortcut): the skis come off, back on their rack
    if (P.mode !== 'walk' || P.veh || P.size > 1.5 || Math.abs(P.pos.x - K.x) + Math.abs(P.pos.z - K.z) > 6) { skisOff(true); return; }
    showBar();
    if (cardFor != null && I.jump) { I.jump = 0; toStart('gate', 'quiet'); }
    if (keyR) { keyR = false; toStart('gate', 'quiet'); }
  }
  let keyR = false;
  addEventListener('keydown', (e) => { if (e.code === 'KeyR' && K && !e.repeat && !document.body.classList.contains('m')) keyR = true; });
  // ---- after duck.animate: the pose, the skis, the spray
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), AX = new V3(1, 0, 0), AY = new V3(0, 1, 0), AZ = new V3(0, 0, 1);
  const nrm = new V3(), fw = new V3(), rt = new V3(), basis = new THREE.Matrix4();
  let tumble = 0;
  function post(dt) {
    if (!K) return;
    const crash = K.crash > 0;
    tumble = crash ? tumble + dt * 9 : 0;
    // the body: crouched in a tuck, leaning into a carve, tumbling in a fall
    const tk = K.tuck, low = (0.18 * tk + 0.06 * K.plough) * duck.root.scale.y / 5;
    qa.setFromAxisAngle(AY, Math.PI - K.yaw);
    qb.setFromAxisAngle(AX, 0.42 * tk); qa.multiply(qb);
    qb.setFromAxisAngle(AZ, crash ? tumble : -K.lean); qa.multiply(qb);
    if (crash) { qb.setFromAxisAngle(AX, 1.2); qa.multiply(qb); }
    duck.root.quaternion.copy(qa); duck.root.position.y -= low + (crash ? 0.3 : 0);
    // the skis: under the feet, along the heading, flat on the snow (tips in a V in the snowplough)
    ground(K.x, K.z, gp);
    const soleY = K.grounded ? gp[0] + 0.03 : K.y - STAND - low;
    nrm.set(-gp[1], 1, -gp[2]).normalize();
    if (!K.grounded) nrm.set(0, 1, 0).lerp(new V3(-gp[1], 1, -gp[2]).normalize(), 0.5).normalize();
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, yaw = K.yaw + (crash ? side * (0.6 + tumble * 0.1) : -side * 0.22 * K.plough);
      fw.set(Math.sin(yaw), 0, -Math.cos(yaw)); fw.addScaledVector(nrm, -fw.dot(nrm)).normalize();
      rt.crossVectors(fw, nrm).normalize();
      basis.makeBasis(rt, nrm, fw.clone().negate()); skis[i].quaternion.setFromRotationMatrix(basis);
      const off = 0.19 + 0.05 * K.plough;
      skis[i].position.set(K.x + Math.cos(K.yaw) * off * side, soleY, K.z + Math.sin(K.yaw) * off * side);
      skis[i].position.addScaledVector(fw, 0.12);
    }
    // the spray: a skid, a snowplough, a landing
    const amt = K.grounded ? Math.min(1, K.skid / 6) + 0.6 * K.plough * Math.min(1, Math.hypot(K.vx, K.vz) / 6) : 0;
    let n = Math.floor(amt * 6 + Math.random());
    if (n > 0 && amt > 0.08) while (n-- > 0) {
      const i = sprayI = (sprayI + 1) % NS, side = Math.random() < 0.5 ? -1 : 1;
      sprayPos[i * 3] = K.x + Math.cos(K.yaw) * 0.3 * side; sprayPos[i * 3 + 1] = gp[0] + 0.1; sprayPos[i * 3 + 2] = K.z + Math.sin(K.yaw) * 0.3 * side;
      const sv = 2 + 3 * amt; sprayVel[i * 3] = K.vx * 0.4 + (Math.random() - 0.5) * sv; sprayVel[i * 3 + 1] = 1.5 + Math.random() * 2.5 * amt; sprayVel[i * 3 + 2] = K.vz * 0.4 + (Math.random() - 0.5) * sv;
      sprayLife[i] = 0.7;
    }
    for (let i = 0; i < NS; i++) {
      if (sprayLife[i] <= 0) { sprayPos[i * 3 + 1] = -1e4; continue; }
      sprayLife[i] -= dt; sprayVel[i * 3 + 1] -= 9 * dt;
      sprayPos[i * 3] += sprayVel[i * 3] * dt; sprayPos[i * 3 + 1] += sprayVel[i * 3 + 1] * dt; sprayPos[i * 3 + 2] += sprayVel[i * 3 + 2] * dt;
    }
    sprayGeo.attributes.position.needsUpdate = true;
  }
  // ---- shortcuts
  function placeAt(s, t, yaw) { fromCourse(s, t, xz); ground(xz[0], xz[1], gp); player.place(xz[0], xz[1], gp[0] + STAND); P.yaw = yaw; P.cam.yaw = yaw; P.vel.set(0, 0, 0); }
  function toStart(what = 'gate', how) {
    labJumped = true;
    if (what === 'rack') { skisOff(); placeAt(RACK.s - 5, RACK.t + 5, 0); P.yaw = P.cam.yaw = Math.atan2(rack.position.x - P.pos.x, -(rack.position.z - P.pos.z)); return 'Ski Run: the skis'; }
    placeAt(READY.s, READY.t, yawDown);
    skisOn(how === 'quiet' ? 'quiet' : true);
    if (what === 'kicker' || what === 'moguls') {
      const s0 = what === 'kicker' ? LAYOUT.kickers[0].s - 45 : LAYOUT.mogulS[0] - 40, t0 = LAYOUT.lineT(s0);
      fromCourse(s0, t0, xz); ground(xz[0], xz[1], gp); K.x = xz[0]; K.z = xz[1]; K.y = gp[0] + STAND;
      const sp = 19; K.vx = COURSE.ux * sp; K.vz = COURSE.uz * sp; K.yaw = yawDown; R.st = 'free'; sync(); P.cam.yaw = yawDown;
    }
    return 'Ski Run';
  }
  let labJumped = false;
  function dive() {
    // a new player: by the start hut, the skis on their rack just ahead; an afternoon of sun on the snow
    if (labJumped) return false;
    toStart('rack');
    try { window.DV && window.DV.time && window.DV.time(14, true); } catch {}
    return true;
  }
  const LAB = [
    { id: 'ski-rack', group: 'Ski Run', name: 'The skis', note: 'On foot by the start hut, the skis on their rack', stay: true, go() { toStart('rack'); } },
    { id: 'ski-gate', group: 'Ski Run', name: 'The start gate', note: 'Skis on, the clock starts when you push through the gate', stay: true, go() { toStart('gate'); } },
    { id: 'ski-kicker', group: 'Ski Run', name: 'The first kicker', note: 'At speed just above it: press Space at the lip', stay: true, go() { toStart('kicker'); } },
    { id: 'ski-moguls', group: 'Ski Run', name: 'The mogul field', note: 'At speed just above the bumps', stay: true, go() { toStart('moguls'); } },
  ];
  function addLab(lab) {
    if (!lab || !Array.isArray(lab.GOTO)) return;
    lab.GOTO.push(...LAB);
    const list = document.getElementById('labList'); if (!list) return;
    const box = document.createElement('div'); box.id = 'skiLab';
    const h = document.createElement('h3'); h.textContent = 'Ski Run'; box.appendChild(h);
    for (const g of LAB) {
      const b = document.createElement('button'); b.className = 'lgo';
      const t = document.createElement('b'); t.textContent = g.name; const sm = document.createElement('small'); sm.textContent = g.note; b.append(t, sm);
      b.onclick = () => { const p = document.getElementById('labPanel'); if (p) p.classList.remove('on'); lab.go(g.id); const go = document.getElementById('go'); if (go) go.click(); };
      box.appendChild(b);
    }
    list.prepend(box);
  }
  return { pre, post, look, lookK, dive, toStart, holdsGuide, lab: addLab, group, R, get K() { return K; }, ground, LAYOUT, skisOff, MEDALS, toCourse, fromCourse, onKicker, rack, COURSE };
}
