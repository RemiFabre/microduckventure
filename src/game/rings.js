// ============================================================================
// Ring trails: chains of glowing rings to thread at speed. Each ring gives a surge of speed and one more note
// of a rising scale; a whole trail gives a fanfare. They lean towards the current goal, so following them helps.
// Under water for the swimmer, in the sky for the flyer. Trails live in slots that wrap around the player, so
// there are always some around, wherever the duck goes. No fail state: a missed ring just waits.
// ============================================================================
import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain, O as TO , WORLD, wrapW } from '../world/terrain.js';
import { sin, cos, floor, min, max, hypot, atan2, ihash, TAU } from '../core/math.js';

const V_RING = /* glsl */`
${GLSL_COMMON}
in vec4 iA;   // centre, radius
in vec4 iB;   // facing (unit), state: 0 waiting, > 0 the time it was threaded
in vec4 iC;   // how far along its trail (0..1), is it the next one (0 / 1), medium (0 sea, 1 sky), on (0 / 1)
out vec3 vWp; out vec3 vN; flat out vec4 vS; out float vTube; flat out float vRad;
void main() {
  float age = iB.w > 0. ? uTime - iB.w : -1.;
  float pop = age >= 0. ? 1. + 2.2 * (1. - exp(-age * 7.)) : 1.;       // a threaded ring bursts outwards
  float show = iC.w * (age < 0. ? 1. : ss(.5, .0, age));
  float pulse = 1. + .06 * sin(uTime * 3.2 + iC.x * 9.) + .16 * iC.y * (.5 + .5 * sin(uTime * 7.));
  // the torus lies in its xy plane; build a frame around the facing direction
  vec3 f = iB.xyz, u = normalize(cross(abs(f.y) > .95 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), f)), r = cross(f, u);
  vec3 l = position; float tube = length(vec2(length(l.xy) - 1., l.z));
  vec3 ring = normalize(vec3(l.xy, 0.));
  // a space ring keeps the same thin line on screen from far away, and stays a thin hoop (not a white band) close by
  float far = iC.z > 1.5 ? clamp(distance(iA.xyz, uCam) / (iA.w * 11.), .22, 9.) : 1.;
  vec3 lp = ring * pop * pulse + (l - ring) * (1. + .6 * iC.y) * far * (age >= 0. ? max(0., 1. - age * 2.) : 1.);
  vec3 w = iA.xyz + (u * lp.x + r * lp.y + f * lp.z) * iA.w * (show > 0. ? 1. : 0.);
  vRad = iA.w * pop;
  vWp = w; vN = u * normal.x + r * normal.y + f * normal.z; vS = vec4(iC.x, iC.y, iC.z, show); vTube = tube;
  gl_Position = projectionMatrix * viewMatrix * vec4(iC.z > 1.5 ? w : bend(w), 1.);
}`;
const F_RING = /* glsl */`
${GLSL_COMMON}
uniform vec4 uHud[6];
layout(location = 0) out highp vec4 fragColor;
in vec3 vWp; in vec3 vN; flat in vec4 vS; in float vTube; flat in float vRad;
void main() {
  if (vS.w <= 0.) discard;
  vec3 V = normalize(uCam - vWp); float d = length(vWp - uCam);
  float rim = pow(max(1. - abs(dot(normalize(vN), V)), 0.), 1.5);
  // sea rings are warm gold (it carries through the blue), sky rings white-gold
  vec3 col = mix(vec3(1., .62, .14), vec3(1., .86, .42), min(vS.z, 1.)) * mix(1., 1.35, vS.x);
  if (vS.z > 1.5) col = mix(vec3(.45, .85, 1.), vec3(1., .9, .5), vS.x);   // towards the star: from blue to its gold
  float glow = (.55 + 1.6 * rim) * (1. + 1.4 * vS.y);
  // light that reaches the eye: its own glow, thinned by the water or the air in between
  float reach = vS.z > 1.5 ? .34 : vS.z > .5 ? exp(-d * .00035) : exp(-d * .014);
  // a ring grazed at its rim passes right in front of the lens: it fades there instead of flashing the screen white
  float lens = ss(.15, .8, d / vRad);
  // fewer rings at once: the far trails fade (the next ring of each keeps most of its light, it is the invitation),
  // and a ring behind the buttons at the top corners is dimmed (one sat right over Customize)
  float fade = vS.z > 1.5 ? 1. : mix(ss(vRad * 150., vRad * 60., d), 1., vS.y * .7);
  vec2 sc = gl_FragCoord.xy * uRes.zw;
  float hud = 1. - .7 * ss(.83, .9, sc.y) * max(ss(.3, .22, sc.x), ss(.66, .74, sc.x));
  for (int i = 0; i < 6; i++) { vec4 r = uHud[i]; if (sc.x > r.x && sc.x < r.z && sc.y > r.y && sc.y < r.w) hud = min(hud, .1); }
  fragColor = vec4(col * glow * reach * vS.w * lens * fade * hud * (vS.z > .5 ? 2.2 : 3.2), 0.);
}`;

const PENTA = [0, 2, 4, 7, 9];

export function createRings({ scene, Q, on = {} }) {
  const tier = Q.tier;
  // two families of trail slots: [tile size, slots per side, rings per trail, spacing, ring radius, medium]
  const FAM = [
    // (the tiles divide the world's period, and the hashes below take the tile's index modulo that, so the same
    // trails are met again after a wrap round the Earth)
    { tile: WORLD / 160, side: 3, n: 10, step: 13, rad: 2.7, sky: 0 },
    { tile: WORLD / 20, side: 3, n: 12, step: 62, rad: 11, sky: 1 },
    { tile: WORLD / 128, side: 2, n: 9, step: 26, rad: 4.4, sky: 3 },
  ];
  let canBoat = false, wasBoat = false;
  const STAR = { n: 20, rad: 520, sky: 2, fixed: true, step: 6000 }; // the trail to the star, built once the star is known
  // the trail along the space guide's star dust, to the nearest world not visited: rings to thread on the way if you
  // like, an invitation only (nothing pulls or turns the duck: a ring's surge pushes along the duck's own nose)
  const GUIDE = { n: 12, rad: 460, sky: 2, fixed: true, step: 6000 };
  const NT = FAM.reduce((a, f) => a + f.side * f.side, 0) + 2, MAXR = 20, CAP = NT * MAXR;
  const geo = new THREE.InstancedBufferGeometry(), torus = new THREE.TorusGeometry(1, 0.062, tier > 1 ? 5 : 8, tier > 1 ? 24 : 40);
  geo.index = torus.index; geo.setAttribute('position', torus.attributes.position); geo.setAttribute('normal', torus.attributes.normal);
  // the rings' numbers, 12 a ring, trail by trail (slot i holds rings i * MAXR...): what the game reads and changes
  const a = new Float32Array(CAP * 12);
  const gbuf = new THREE.InstancedInterleavedBuffer(new Float32Array(CAP * 12), 12); gbuf.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iA', new THREE.InterleavedBufferAttribute(gbuf, 4, 0)); geo.setAttribute('iB', new THREE.InterleavedBufferAttribute(gbuf, 4, 4)); geo.setAttribute('iC', new THREE.InterleavedBufferAttribute(gbuf, 4, 8));
  geo.instanceCount = 0; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  // the HUD's boxes (the game sets them: setHud), in screen units 0..1, y up: a ring behind one is dimmed
  const uHud = { value: Array.from({ length: 6 }, () => new THREE.Vector4(2, 2, 2, 2)) };
  const mesh = new THREE.Mesh(geo, worldMaterial({ vert: V_RING, frag: F_RING, uniforms: { uHud }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false; mesh.renderOrder = 28; scene.add(mesh);

  // trails: slot i of family f; its rings are instances [i * MAXR, i * MAXR + n)
  const trails = [];
  let base = 0;
  for (const f of FAM) for (let k = 0; k < f.side * f.side; k++) {
    const c = f.tile / f.side;
    trails.push({ f, i: base++, hx: ((k % f.side) + 0.2 + 0.6 * ihash(k, 1, f.tile)) * c, hz: (floor(k / f.side) + 0.2 + 0.6 * ihash(k, 2, f.tile)) * c, kx: 1 << 30, kz: 1 << 30, on: false, left: 0, cx: 0, cy: 0, cz: 0, got: new Uint8Array(MAXR) });
  }
  const star = { f: STAR, i: base++, on: false, left: 0, cx: 0, cy: 0, cz: 0, got: new Uint8Array(MAXR), fixed: true, built: false, armed: true };
  trails.push(star);
  const gtr = { f: GUIDE, i: base++, on: false, left: 0, cx: 0, cy: 0, cz: 0, got: new Uint8Array(MAXR), fixed: true, built: false, armed: true, id: null };
  trails.push(gtr);
  let dirty = false, combo = 0, comboT = 0, total = 0;
  // how far a trail's rings reach from its middle (cx, cy, cz), a burst ring and a far space ring's thicker line included
  function bound(t) {
    let r = 0; const b0 = t.i * MAXR;
    for (let i = 0; i < MAXR; i++) { const o = (b0 + i) * 12; if (!a[o + 11]) continue; r = max(r, hypot(a[o] - t.cx, a[o + 1] - t.cy, a[o + 2] - t.cz) + 4 * a[o + 3]); }
    t.br = r;
  }
  const last = new THREE.Vector3(); let hasLast = false;

  function build(t, kx, kz, goal) {
    const f = t.f, x0 = t.hx + kx * f.tile, z0 = t.hz + kz * f.tile;
    const N = Math.round(WORLD / f.tile), mx = ((kx % N) + N) % N, mz = ((kz % N) + N) % N, seed = ihash(mx * 7 + t.i, mz * 13 - t.i, 5);
    // lean towards the goal, with a meander
    const toGoal = goal ? atan2(goal.x - x0, -(goal.z - z0)) : seed * TAU, th0 = toGoal + (ihash(mx, mz, t.i) - 0.5) * 1.6, ph = seed * 9, hb = 90 + 380 * ihash(mz, mx, t.i + 3);
    let x = x0, z = z0, ok = ihash(mx + t.i * 3, mz, 11) < (f.sky === 3 ? 0.95 : 0.8) && hypot(wrapW(x0), wrapW(z0)) > (f.sky === 3 ? 60 : f.sky ? 300 : 45) && (f.sky !== 3 || canBoat);
    t.cx = 0; t.cy = 0; t.cz = 0;
    for (let i = 0; i < f.n && ok; i++) {
      const th = th0 + 0.55 * sin(i * 0.5 + ph), o = (t.i * MAXR + i) * 12;
      const h = terrain(x, z); let y;
      if (f.sky === 3) { if (h > -2.5) { ok = false; break; } y = i % 3 === 2 ? 7.2 : 2.5; }
      else if (f.sky) y = max(hb + 55 * sin(i * 0.4 + ph * 2), h + 45, 30);
      else { if (TO[4] > 0.01 || h > -10) { ok = false; break; } y = min(h + 5.6 + 1.9 * sin(i * 0.7 + ph), -5.5); if (y < h + 3.2) { ok = false; break; } }
      a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = f.rad;
      a[o + 7] = 0; a[o + 8] = i / (f.n - 1); a[o + 9] = 0; a[o + 10] = f.sky === 3 ? 1 : f.sky; a[o + 11] = 1;
      t.cx += x / f.n; t.cy += y / f.n; t.cz += z / f.n;
      x += sin(th) * f.step; z -= cos(th) * f.step;
    }
    // each ring faces along the trail
    for (let i = 0; i < f.n && ok; i++) {
      const o = (t.i * MAXR + i) * 12, p = (t.i * MAXR + max(i - 1, 0)) * 12, q = (t.i * MAXR + min(i + 1, f.n - 1)) * 12;
      const dx = a[q] - a[p], dy = a[q + 1] - a[p + 1], dz = a[q + 2] - a[p + 2], l = hypot(dx, dy, dz) || 1;
      a[o + 4] = dx / l; a[o + 5] = dy / l; a[o + 6] = dz / l;
    }
    for (let i = ok ? f.n : 0; i < MAXR; i++) a[(t.i * MAXR + i) * 12 + 11] = 0;
    t.on = ok; t.left = ok ? f.n : 0; t.got.fill(0); dirty = true; bound(t);
  }

  // the trail to the star: 20 big rings on the line from `from` to just short of `to`
  function buildStar(from, to) {
    const t = star, f = STAR, x0 = from.x, y0 = from.y, z0 = from.z, dx = to.x - x0, dy = to.y - y0, dz = to.z - z0, L = hypot(dx, dy, dz);
    f.step = L / (f.n + 1.5);
    for (let i = 0; i < f.n; i++) {
      const k = (i + 1.3) / (f.n + 1.8), o = (t.i * MAXR + i) * 12;
      a[o] = x0 + dx * k; a[o + 1] = y0 + dy * k; a[o + 2] = z0 + dz * k; a[o + 3] = f.rad * (0.75 + 0.5 * k);
      a[o + 4] = dx / L; a[o + 5] = dy / L; a[o + 6] = dz / L; a[o + 7] = 0; a[o + 8] = i / (f.n - 1); a[o + 9] = 0; a[o + 10] = 2; a[o + 11] = 1;
    }
    on.starTrail?.(a[t.i * MAXR * 12], a[t.i * MAXR * 12 + 1], a[t.i * MAXR * 12 + 2], to.x, to.y, to.z, f.rad * 3);
    t.cx = x0 + dx * 0.5; t.cy = y0 + dy * 0.5; t.cz = z0 + dz * 0.5; t.on = true; t.left = f.n; t.got.fill(0); t.built = true; dirty = true; bound(t);
  }
  function hideStar() { if (!star.built) return; for (let i = 0; i < STAR.n; i++) a[(star.i * MAXR + i) * 12 + 11] = 0; star.on = false; star.built = false; dirty = true; }
  // the guide's trail: from a few km ahead of the duck, on the line to the target world, stopping short of its
  // ground (r: the world's radius, m). Rings spaced evenly, bigger towards the world.
  const gv = new THREE.Vector3();
  function buildGuide(from, to, r, id) {
    const t = gtr, f = GUIDE, dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, L = hypot(dx, dy, dz);
    const s0 = min(4000, 0.1 * L), s1 = L - r - max(3000, 0.06 * L);
    if (!(L > 1) || s1 - s0 < 20000) { hideGuide(); return; }
    const n = min(f.n, max(4, floor((s1 - s0) / 12000)));
    for (let i = 0; i < MAXR; i++) a[(t.i * MAXR + i) * 12 + 11] = 0;
    for (let i = 0; i < n; i++) {
      const k = (s0 + (s1 - s0) * (n > 1 ? i / (n - 1) : 0)) / L, o = (t.i * MAXR + i) * 12;
      a[o] = from.x + dx * k; a[o + 1] = from.y + dy * k; a[o + 2] = from.z + dz * k; a[o + 3] = f.rad * (0.8 + 0.5 * i / max(n - 1, 1));
      a[o + 4] = dx / L; a[o + 5] = dy / L; a[o + 6] = dz / L; a[o + 7] = 0; a[o + 8] = i / max(n - 1, 1); a[o + 9] = 0; a[o + 10] = 2; a[o + 11] = 1;
    }
    f.n = n; f.step = (s1 - s0) / max(n - 1, 1);
    const o0 = t.i * MAXR * 12, o1 = (t.i * MAXR + n - 1) * 12;
    on.starTrail?.(a[o0], a[o0 + 1], a[o0 + 2], a[o1], a[o1 + 1], a[o1 + 2], f.rad * 3);
    t.cx = (a[o0] + a[o1]) / 2; t.cy = (a[o0 + 1] + a[o1 + 1]) / 2; t.cz = (a[o0 + 2] + a[o1 + 2]) / 2;
    t.on = true; t.left = n; t.got.fill(0); t.built = true; t.id = id; dirty = true; bound(t);
  }
  function hideGuide() { if (!gtr.built) return; for (let i = 0; i < MAXR; i++) a[(gtr.i * MAXR + i) * 12 + 11] = 0; gtr.on = false; gtr.built = false; gtr.id = null; dirty = true; }

  // one trail: which ring is next, and which ones the duck has passed through on its way from `from` to where it is.
  // Its rings are the instances base0... of the buffer A; true when A has changed
  function thread(t, base0, A, from, P, now) {
    const f = t.f, px = P.pos.x, py = P.pos.y, pz = P.pos.z; let ch = false;
    // which ring is next (the first not yet threaded) glows brighter
    let next = -1;
    for (let i = 0; i < f.n; i++) {
      const o = (base0 + i) * 12;
      if (t.got[i]) { if (A[o + 9]) { A[o + 9] = 0; ch = true; } continue; }
      if (next < 0) next = i;
      const isNext = next === i ? 1 : 0; if (A[o + 9] !== isNext) { A[o + 9] = isNext; ch = true; }
      // did the duck pass through it this frame? (the path from the last frame crosses the ring's disc)
      const cx = A[o], cy = A[o + 1], cz = A[o + 2], nx = A[o + 4], ny = A[o + 5], nz = A[o + 6], R = (A[o + 3] * 1.12 + 0.7 * P.size) * ((P.pow && P.pow.magnet) || 1); // (the Current gem: a ring catches the duck from further)
      const d0 = (from.x - cx) * nx + (from.y - cy) * ny + (from.z - cz) * nz, d1 = (px - cx) * nx + (py - cy) * ny + (pz - cz) * nz;
      let hit = false;
      if (d0 * d1 <= 0 && d0 !== d1) { const k = d0 / (d0 - d1), hx = from.x + (px - from.x) * k - cx, hy = from.y + (py - from.y) * k - cy, hz = from.z + (pz - from.z) * k - cz; hit = hx * hx + hy * hy + hz * hz < R * R; }
      if (!hit) continue;
      t.got[i] = 1; t.left--; A[o + 7] = now; ch = true; total++;
      combo = comboT > 0 ? combo + 1 : 1; comboT = f.sky > 1 ? 5 : f.sky ? 3.2 : 2.6;
      on.ring?.(combo, f.sky, total);
      if (t.left === 0) { on.trail?.(f.n, f.sky, total); t.on = false; t.done = now; }
    }
    return ch;
  }
  // ---- a row of the boat's rings on another world (Ember's rivers of lava, lab/lava.js), in a small mesh of its own:
  // the rest of the rings is put away there. pts: [{ x, y, z, nx, ny, nz }] (at most 9; the game's coordinates) lays
  // them, fresh = false keeps which ones are threaded (they have only moved); null takes them away
  const LAVA = { n: 9, step: 26, rad: 4.8, sky: 3, fixed: true }, ltr = { f: LAVA, got: new Uint8Array(MAXR), left: 0, on: false }, lLast = new THREE.Vector3(); let lHas = false;
  const lGeo = new THREE.InstancedBufferGeometry(), lBuf = new THREE.InstancedInterleavedBuffer(new Float32Array(LAVA.n * 12), 12); lGeo.index = torus.index;
  lGeo.setAttribute('position', torus.attributes.position); lGeo.setAttribute('normal', torus.attributes.normal);
  ['iA', 'iB', 'iC'].forEach((k, i) => lGeo.setAttribute(k, new THREE.InterleavedBufferAttribute(lBuf, 4, 4 * i))); lGeo.boundingSphere = geo.boundingSphere;
  const lMesh = new THREE.Mesh(lGeo, mesh.material); lMesh.frustumCulled = false; lMesh.renderOrder = 28; lMesh.visible = false; scene.add(lMesh);
  function layRow(pts, fresh) {
    lMesh.visible = ltr.on = !!pts; lHas = false; if (!pts) return;
    const A = lBuf.array; if (fresh) { ltr.got.fill(0); ltr.left = LAVA.n; }
    pts.forEach((p, i) => { const o = i * 12; A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = LAVA.rad; A[o + 4] = p.nx; A[o + 5] = p.ny; A[o + 6] = p.nz; if (fresh) A[o + 7] = 0; A[o + 8] = i / (LAVA.n - 1); A[o + 9] = 0; A[o + 10] = 1; A[o + 11] = 1; });
    lBuf.needsUpdate = true;
  }
  // each frame there; true while some of the row is left
  function updateRow(dt, P) {
    if (!ltr.on) return false; comboT -= dt; if (comboT <= 0) combo = 0;
    if (lHas && P.size < 1.5) { if (thread(ltr, 0, lBuf.array, lLast, P, G.uTime.value)) lBuf.needsUpdate = true; if (!ltr.left) ltr.on = false; }
    lLast.copy(P.pos); lHas = true; return ltr.on;
  }

  // what is drawn: the rings laid of each trail that is on (or finished less than a second ago: its last ring's burst),
  // and whose sphere is in the camera's view (widened by the bend of the far ground, which lowers them on screen).
  // Packed again only when a ring changed or a trail came into view or left it.
  const frus = new THREE.Frustum(), pmx = new THREE.Matrix4(), tsph = new THREE.Sphere(), seen = new Uint8Array(trails.length);
  function pack(camera, now) {
    frus.setFromProjectionMatrix(pmx.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const cu = G.uCurve.value, cp = camera.position; let ch = dirty;
    for (let j = 0; j < trails.length; j++) {
      const t = trails[j]; let v = 0;
      if (t.br > 0 && (t.on || now - (t.done || -9) < 1)) {
        const dx = t.cx - cp.x, dz = t.cz - cp.z, d = Math.sqrt(dx * dx + dz * dz) + t.br;
        tsph.center.set(t.cx, t.cy, t.cz); tsph.radius = t.br + (t.f.sky === 2 ? 0 : cu * d * d);
        v = frus.intersectsSphere(tsph) ? 1 : 0;
      }
      if (v !== seen[j]) { seen[j] = v; ch = true; }
    }
    dirty = false; if (!ch) return;
    const g = gbuf.array; let n = 0;
    for (let j = 0; j < trails.length; j++) {
      if (!seen[j]) continue;
      const b0 = trails[j].i * MAXR;
      for (let i = 0; i < MAXR; i++) { const o = (b0 + i) * 12; if (!a[o + 11]) continue; const w = n++ * 12; for (let k = 0; k < 12; k++) g[w + k] = a[o + k]; }
    }
    geo.instanceCount = n; gbuf.clearUpdateRanges(); if (n) { gbuf.addUpdateRange(0, n * 12); gbuf.needsUpdate = true; }
  }

  // goal: the quest's current item ({ id, pos }) or null; guide: the space guide's target ({ id, pos, dist }, the
  // game's coordinates) or null
  function update(dt, P, camera, goalItem, guide) {
    const goal = goalItem ? goalItem.pos : null;
    const tr = guide && guide.trail, gid = tr ? (tr.on > 0.5 && tr.id !== 'point' ? tr.id : null) : guide && guide.id !== 'point' ? guide.id : null;
    if (!(guide && guide.id) || star.built || P.pos.y < 17000) { hideGuide(); gtr.armed = true; }
    else if (gid && ((gtr.armed && P.pos.y > 18000) || (gtr.built && gtr.id !== gid))) {
      const r = max(gv.copy(guide.pos).sub(P.pos).length() - (guide.dist || 0), 0);
      buildGuide(P.pos, guide.pos, r, gid); gtr.armed = false;
    }
    const show = P.size < 1.5;
    // the star trail is laid once, from where the duck leaves the air (18 km up), along the line to the star;
    // it is laid again each time the duck comes back up from below 17 km
    if (P.can.jet && goalItem && goalItem.far) { // (the star, then the reactor)
      if (P.pos.y < 17000) star.armed = true;
      if ((star.armed || !star.built) && P.pos.y > 18000 && P.vel.y > 0) { buildStar(P.pos, goal); star.armed = false; }
    } else { hideStar(); star.armed = true; }
    mesh.visible = show; if (!show) { hasLast = false; return; }   // (dirty stays: packed when shown again)
    const px = P.pos.x, py = P.pos.y, pz = P.pos.z, now = G.uTime.value;
    if (!hasLast || last.distanceToSquared(P.pos) > 9e6) last.copy(P.pos);
    hasLast = true;
    comboT -= dt; if (comboT <= 0) combo = 0;
    canBoat = !!P.can.boat; if (canBoat !== wasBoat) { wasBoat = canBoat; for (const t of trails) if (t.f.sky === 3) t.kx = 1 << 30; } // the boat's rings are there while the boat is the vehicle
    for (const t of trails) {
      const f = t.f;
      if (!t.fixed) {
        const kx = floor((px - t.hx) / f.tile + 0.5), kz = floor((pz - t.hz) / f.tile + 0.5);
        if (kx !== t.kx || kz !== t.kz) { t.kx = kx; t.kz = kz; build(t, kx, kz, f.sky === 3 ? goal : f.sky ? (P.can.fly ? goal : null) : goal); }
      }
      if (!t.on || (f.sky === 3 && P.mode !== 'boat')) continue; // (any duck that passes through one threads it)
      const reach = f.n * f.step * 0.75 + 30 + f.rad * 4;
      if (hypot(px - t.cx, py - t.cy, pz - t.cz) > reach) continue;
      if (thread(t, t.i * MAXR, a, last, P, now)) dirty = true;
    }
    last.copy(P.pos);
    pack(camera, now);
  }
  // the nearest ring still to thread that lies ahead of the duck, in the sea (sky 0) or in the air (sky 1), for the
  // autopilot; null if none within `range`
  const aheadOut = { x: 0, y: 0, z: 0, d: 0 };
  function nearestAhead(P, range, sky) {
    let best = null, bd = range;
    for (const t of trails) {
      const f = t.f; if (!t.on || t.fixed || f.sky !== sky || (f.sky === 3 ? P.mode !== 'boat' : f.sky ? !P.can.fly : !P.can.swim)) continue;
      if (hypot(P.pos.x - t.cx, P.pos.y - t.cy, P.pos.z - t.cz) > range + f.n * f.step) continue;
      for (let i = 0; i < f.n; i++) {
        if (t.got[i]) continue;
        const o = (t.i * MAXR + i) * 12, dx = a[o] - P.pos.x, dy = a[o + 1] - P.pos.y, dz = a[o + 2] - P.pos.z, d = hypot(dx, dy, dz);
        if (d < bd && d > 1 && (dx * P.fwd.x + dy * P.fwd.y + dz * P.fwd.z) / d > 0.62) { bd = d; best = o; }
        break; // only the first ring not yet threaded: the trail is flown in order
      }
    }
    if (best === null) return null;
    aheadOut.x = a[best]; aheadOut.y = a[best + 1]; aheadOut.z = a[best + 2]; aheadOut.d = bd; return aheadOut;
  }
  // the duck has been wrapped round the Earth by (dx, dz): the trail to the star, which lives in space, moves with it
  const wv = new THREE.Vector3();
  function warped(q, t) {
    if (star.built) {
      for (let i = 0; i < STAR.n; i++) { const o = (star.i * MAXR + i) * 12; wv.set(a[o], a[o + 1], a[o + 2]).applyQuaternion(q).add(t); a[o] = wv.x; a[o + 1] = wv.y; a[o + 2] = wv.z; wv.set(a[o + 4], a[o + 5], a[o + 6]).applyQuaternion(q); a[o + 4] = wv.x; a[o + 5] = wv.y; a[o + 6] = wv.z; }
      wv.set(star.cx, star.cy, star.cz).applyQuaternion(q).add(t); star.cx = wv.x; star.cy = wv.y; star.cz = wv.z; dirty = true;
    }
    if (gtr.built) {
      for (let i = 0; i < GUIDE.n; i++) { const o = (gtr.i * MAXR + i) * 12; wv.set(a[o], a[o + 1], a[o + 2]).applyQuaternion(q).add(t); a[o] = wv.x; a[o + 1] = wv.y; a[o + 2] = wv.z; wv.set(a[o + 4], a[o + 5], a[o + 6]).applyQuaternion(q); a[o + 4] = wv.x; a[o + 5] = wv.y; a[o + 6] = wv.z; }
      wv.set(gtr.cx, gtr.cy, gtr.cz).applyQuaternion(q).add(t); gtr.cx = wv.x; gtr.cy = wv.y; gtr.cz = wv.z; dirty = true;
    }
    last.applyQuaternion(q).add(t);
    for (const tr of trails) if (!tr.fixed) { tr.kx = 1 << 30; if (tr.on) { tr.on = false; for (let i = 0; i < MAXR; i++) a[(tr.i * MAXR + i) * 12 + 11] = 0; dirty = true; } } // the sea's and the sky's trails are laid again where they belong
  }
  function shift(dx, dz) {
    if (star.built) { for (let i = 0; i < STAR.n; i++) { const o = (star.i * MAXR + i) * 12; a[o] += dx; a[o + 2] += dz; } star.cx += dx; star.cz += dz; dirty = true; }
    if (gtr.built) { for (let i = 0; i < GUIDE.n; i++) { const o = (gtr.i * MAXR + i) * 12; a[o] += dx; a[o + 2] += dz; } gtr.cx += dx; gtr.cz += dz; dirty = true; }
    last.x += dx; last.z += dz;
  }
  // boxes: [left, top, right, bottom] in CSS pixels, W x H the window (the first 6 are used)
  function setHud(boxes, W, H) { uHud.value.forEach((v, i) => { const b = boxes[i]; if (b) v.set(b[0] / W, 1 - b[3] / H, b[2] / W, 1 - b[1] / H); else v.set(2, 2, 2, 2); }); }
  return { mesh, data: a, layRow, updateRow, update, view: (c) => pack(c, G.uTime.value), shift, warped, trails, nearestAhead, setHud, note: (i) => 523.25 * Math.pow(2, (PENTA[(i - 1) % 5] + 12 * floor((i - 1) / 5)) / 12), get total() { return total; }, set total(v) { total = v; } };
}
