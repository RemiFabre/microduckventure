// ============================================================================
// The sonar: a soft ring that spreads through the water from the duck (the R key, or the small button on the screen).
// What it passes glows for about four seconds, near the duck only: gold where a creature swims, teal on the sponge and
// coral gardens, the wreck and the stone tail. Nothing is written on a map and nothing far away is told.
// The glow itself is in the sea's own shaders (sonarGlow and sonarRing, core/shaderlib.js: no new program for it). This
// file keeps the pulse's clock, draws the ring in the water and the soft halos that show through the kelp (two draw
// calls, one shader program, only while a pulse lives), and looks after the button, the key and the wait between pulses.
//   const sonar = createSonar(ctx)     sonar.update(dt, away) once a frame, after life.update     sonar.ping()
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, SONAR, worldMaterial } from '../core/shaderlib.js';
import { terrain } from '../world/terrain.js';
import { cos, sin, min, hypot } from '../core/math.js';

const WAIT = 6.5;                 // seconds from one pulse to the next (a pulse and its glow are over by then)
const NLIFE = 10, NREEF = 7, N = NLIFE + NREEF, APART = 14; // halos at most, and the metres between two reef halos

const V_SONAR = /* glsl */`
${GLSL_COMMON}
in vec4 iS;
uniform vec3 uCR, uCU;
out vec2 vUv; out vec3 vWp; flat out vec2 vK;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  vec3 w; vUv = q; vK = vec2(iS.w, 1.);
  if (iS.w > 1.5) { float R = uSonar.w + 3.; w = uSonar.xyz + vec3(q.x, 0., q.y) * R; vUv = q * R; }
  else {
    float d = distance(iS.xyz, uCam);
    vK.y = sonarLit(iS.xyz) * ss(3., 9., d);
    w = iS.xyz + (normalize(uCR) * q.x + normalize(uCU) * q.y) * max(iS.w > .5 ? 2.6 : 2., d * .05);
  }
  vWp = w;
  if (iS.w < 0. || uSonar.w <= 0. || vK.y <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
const F_SONAR = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec2 vUv; in vec3 vWp; flat in vec2 vK;
void main() {
  float r = length(vUv), fw = fwidth(r);
  if (vK.x > 1.5) {
    float d = distance(vWp, uCam), q = (r - uSonar.w) / max(1.1, fw * 1.5);
    float a = exp(-q * q) * .3 + ss(-9., 0., r - uSonar.w) * step(r, uSonar.w) * .05;
    fragColor = vec4(vec3(.30, .95, .90) * a * (1. - ss(SONAR_REACH * .5, SONAR_REACH, uSonar.w)) * ss(1., 5., d) * exp(-.012 * d) * ss(0., -1., vWp.y), 0.);
    return;
  }
  float e = (r - .72) / .07, s = ss(1., 0., r), a = s * s * .3 + exp(-e * e) * .16;
  fragColor = vec4((vK.x > .5 ? vec3(1., .74, .30) : vec3(.22, .92, .78)) * a * vK.y, 0.);
}`;

export function createSonar({ scene, G, P, life, camU, audio, button, busy, first, onFirst }) {
  const quad = (n) => {
    const g = new THREE.InstancedBufferGeometry(), at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-1), 4);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('iS', at);
    g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9); return { g, at, a: at.array };
  };
  const mesh = (o, depthTest) => {
    const m = new THREE.Mesh(o.g, worldMaterial({ vert: V_SONAR, frag: F_SONAR, uniforms: camU, side: THREE.DoubleSide, transparent: true, depthWrite: false, depthTest,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = 22; scene.add(m); return m;
  };
  const wave = quad(1), marks = quad(N); wave.a[3] = 2;
  const waveMesh = mesh(wave, true), markMesh = mesh(marks, false); // (the halos show through the leaves in front of them)

  let wait = 0, shown = null, told = !first, fill = -1, away = false, live = [];
  const S = G.uSonar.value, { schools, mantas, slotPos, slotOn, kindOf, NC } = life.dbg;

  // ---- where a school or a manta is now (the same path as in its vertex shader); false when the place is empty
  const at = new THREE.Vector3();
  function whereIs(t) {
    const s = t.set, o = t.i * 4, d = s.data, R = d[o + 3], fish = s === schools; if (!(R > 0)) return false;
    const b = s.b, j = fish ? t.i * s.per * 4 : o, a = G.uTime.value * b[j + 1] + (fish ? b[j + 3] * 6.3 : b[j]);
    // (a small school is spread all round its circle: its middle is the place to look at)
    if (fish && R < 10) at.set(d[o], d[o + 1], d[o + 2]);
    else if (fish) at.set(d[o] + R * cos(a), d[o + 1] + 2.2 * sin(3 * a + b[j + 3] * 17), d[o + 2] + R * 0.6 * sin(a));
    else at.set(d[o] + R * cos(a), d[o + 1] + 2.5 * sin(2 * a + b[j + 3]), d[o + 2] + R * 0.75 * sin(a));
    return true;
  }

  // ---- what stands within reach when the pulse leaves, nearest first; returns how many creatures
  function look() {
    const c = P.pos, a = marks.a, near = [], reefs = []; a.fill(-1); live = [];
    for (const set of [schools, mantas]) for (let i = 0; i < set.n; i++) {
      const t = { set, i }; if (!whereIs(t)) continue;
      const d = at.distanceTo(c); if (d < SONAR.reach) near.push({ t, d, x: at.x, y: at.y, z: at.z });
    }
    const reef = (x, y, z) => { const d = hypot(x - c.x, y - c.y, z - c.z); if (d < SONAR.reach) reefs.push({ d, x, y, z }); };
    for (let i = 0; i < NC; i++) {
      if (!slotOn[i] || kindOf(i) !== 1) continue;
      const x = slotPos[i * 2], z = slotPos[i * 2 + 1]; if (hypot(x - c.x, z - c.z) < SONAR.reach) reef(x, terrain(x, z) + 1.2, z);
    }
    for (const p of life.setPieces) reef(p.x, p.y, p.z);
    const byD = (p, q) => p.d - q.d; near.sort(byD); reefs.sort(byD);
    const put = (k, p, kind) => { a[k * 4] = p.x; a[k * 4 + 1] = p.y; a[k * 4 + 2] = p.z; a[k * 4 + 3] = kind; };
    for (let k = 0; k < min(near.length, NLIFE); k++) { put(k, near[k], 1); live.push({ k, t: near[k].t }); }
    const kept = [];
    for (const p of reefs) { if (kept.length >= NREEF) break; if (kept.some((q) => hypot(q.x - p.x, q.z - p.z) < APART)) continue; put(NLIFE + kept.length, p, 0); kept.push(p); }
    marks.at.needsUpdate = true;
    return near.length;
  }

  const ready = () => !away && P.pos.y < -0.5 && G.uCam.value.y < 0;
  function ping() {
    if (wait > 0 || busy() || !ready()) return false;
    const n = look();
    S.set(P.pos.x, P.pos.y, P.pos.z, 0.01); wait = WAIT;
    audio.sonar(n ? 1 : 0);
    if (!told) { told = true; button.classList.remove('new'); onFirst(); }
    return true;
  }

  // ---- the button and the key
  button.addEventListener('pointerdown', (e) => { e.preventDefault(); ping(); });
  button.addEventListener('click', (e) => { button.blur(); if (e.detail === 0) ping(); }); // (pressed from the keyboard or by a screen reader)
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyR' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) return;
    ping();
  });
  button.classList.toggle('new', !told);

  function update(dt, isAway) {
    away = isAway;
    if (S.w > 0) { S.w += SONAR.speed * dt; if (S.w > SONAR.reach + SONAR.tail || !ready()) S.w = 0; }
    const on = S.w > 0;
    waveMesh.visible = on && S.w < SONAR.reach; markMesh.visible = on;
    if (on && live.length) {
      const a = marks.a;
      for (const m of live) {
        const o = m.k * 4; if (a[o + 3] < 0) continue;
        // (a school that has moved elsewhere leaves its halo out, it does not take it along)
        if (!whereIs(m.t) || hypot(at.x - a[o], at.y - a[o + 1], at.z - a[o + 2]) > 6) { a[o + 3] = -1; continue; }
        a[o] = at.x; a[o + 1] = at.y; a[o + 2] = at.z;
      }
      marks.at.needsUpdate = true;
    }
    if (wait > 0) wait -= dt;
    const f = wait > 0 ? Math.floor((1 - wait / WAIT) * 40) / 40 : 1;
    if (f !== fill) { fill = f; button.style.setProperty('--f', f); button.classList.toggle('wait', f < 1); }
    const v = ready(); if (v !== shown) { shown = v; button.style.display = v ? '' : 'none'; }
  }
  return { update, ping, get wait() { return wait; }, marks: marks.a };
}
