import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';

const NM = 44;   // the motes of the trail
// each world's light (the others take theirs from their ground's colour)
const LIGHT = { moon: [0.72, 0.84, 1.0], moon2: [1.0, 0.40, 0.24], pebble: [1.0, 0.80, 0.52], cheese: [1.0, 0.84, 0.18], snow: [0.50, 0.84, 1.0],
  ember: [1.0, 0.34, 0.07], bonbon: [1.0, 0.42, 0.74], nest: [0.42, 1.0, 0.38], giant: [0.96, 0.74, 0.48], hole: [0.70, 0.45, 1.0] };

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 iA;   // a light: the world's middle as seen from the camera, its radius.  A mote: where along the trail 0..1, a random number
in vec4 iB;   // a light: its colour, its state (0 visited, 1 not yet, 2 the guide's target)
in vec4 iC;   // a light: a phase, how much it shows.  w: 0 a light, 1 a mote
uniform vec4 uGA;   // the trail: where it starts, as seen from the camera; how far it goes (m)
uniform vec4 uGU;   // its way (unit); its step (m): half the motes lie nearer than this
uniform vec4 uGC;   // its colour, how much it shows
out vec2 vQ; flat out vec4 vC; flat out vec4 vK;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  float pa = 2. / (projectionMatrix[1][1] * uRes.y);
  float K = clamp(min(uRes.x, uRes.y) / 540., 1., 4.);
  vec3 X = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), Y = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 c; float px, show;
  if (iC.w < .5) {
    float d = length(iA.xyz), r = iA.w;
    float rho = r / (max(d, r * 1.001) * pa * K);      // the world's radius on the screen, in those pixels
    show = (1. - ss(12., 40., rho)) * iC.y;
    px = clamp(rho * 2. + 12., 14., 46.) * (iB.w > .5 ? 1.3 : 1.);
    // Drawn half way to the world: what is near (the duck, rocks) still hides it, and it never fights its own
    // world for the depth buffer, which cannot tell 100 m from 500 km away. (Another world in the way: index.js.)
    c = iA.xyz * .5;
    vK = vec4(px, max(rho, 1.3), show, iB.w); vC = vec4(iB.rgb, iC.x);
  } else {
    // the motes drift from the duck to the target: evenly spread on the screen when the way lies ahead
    float f = fract(iA.x + uTime * .03), s = uGU.w * f / (1. - f);
    show = uGC.w * ss(0., .07, f) * pow(1. - f, .7) * ss(uGA.w, uGA.w * .8, s) * (.55 + .45 * sin(uTime * 2.6 + iA.y * 50.));
    px = 3. + 3.4 * (1. - f) * (1. - f) + 1.2 * iA.y;
    c = uGA.xyz + uGU.xyz * s;
    vK = vec4(px, 0., show, -1.); vC = vec4(uGC.rgb, 0.);
  }
  if (show < .004) { gl_Position = vec4(2., 2., 2., 1.); vQ = vec2(0.); return; }
  float dc = length(c), k = squeeze(dc) / dc;
  vec4 cp = projectionMatrix * vec4(mat3(viewMatrix) * ((c + (X * q.x + Y * q.y) * (px * K * pa * dc)) * k), 1.);
  cp.z = min(cp.z, cp.w * .999999);
  gl_Position = cp; vQ = q;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec2 vQ; flat in vec4 vC; flat in vec4 vK;
void main() {
  vec2 q = clamp(vQ, -1., 1.);   // (kept inside their range: under 4x MSAA a quad thinner than a pixel gets its varyings from far outside it)
  float r = length(q), I; vec3 col = vC.rgb;
  if (vK.w < -.5) I = exp(-r * r * 4.5) * (1. - sat(r)) * 1.5;
  else {
    float R = vK.x, rp = r * R, core = vK.y;   // pixels
    float c0 = exp(-rp * rp / (core * core * 1.3));
    float halo = .34 / (1. + rp * rp / (core * core * 5. + 12.));
    vec2 a = abs(q) * R;
    float ray = (exp(-a.y * .85) * exp(-a.x * .15) + exp(-a.x * .85) * exp(-a.y * .15)) * .6;
    I = c0 * 2.4 + halo + ray;
    if (vK.w > .5) {
      // not visited yet: it breathes, and a ring runs out from it (faster round the guide's target)
      I *= .8 + .2 * sin(uTime * 1.7 + vC.a * 6.283);
      float rr = fract(uTime * (vK.w > 1.5 ? .5 : .3) + vC.a) * R, e = rp - rr;
      I += exp(-e * e / 2.2) * (1. - rr / R) * (vK.w > 1.5 ? 1.2 : .65);
    } else I *= .6;
    I *= 1. - ss(.72, 1., r);
    col = mix(col, vec3(1.), sat(c0 * .75));
    // a world wide enough to be seen keeps its own face: the light is then a glow round it
    I *= mix(1., ss(core * .86, core * 1.12, rp), ss(3., 6.5, core));
  }
  fragColor = vec4(min(col * (I * vK.z * uSp.w), vec3(30.)), 0.);
}`;

// places: index.js's list (id, name, kind, u: the middle in the universe, r, found, pos). radius: { id: metres }
// for the places whose light is not as wide as the place itself (the black hole). balls: [{ c, r }] in the
// universe: what can stand in front of a place (the worlds, the giant).
// Each place also gets `hidden` here: true while a ball stands between the camera and its middle (the game's HUD
// can leave its name out then).
export function createGuide(U, F, places, radius = {}, balls = []) {
  const lit = places.filter((p) => p.u), NL = lit.length, N = NL + NM;
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
  const a = buf.array;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); g.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
  g.instanceCount = N; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  const uGA = { value: new THREE.Vector4() }, uGU = { value: new THREE.Vector4(0, 0, -1, 10) }, uGC = { value: new THREE.Vector4(1, 1, 1, 0) };
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: { ...U, uGA, uGU, uGC }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 7;
  const colOf = (p) => LIGHT[p.id] || [0.8, 0.9, 1];
  lit.forEach((p, i) => { const o = i * 12, c = colOf(p); a[o + 4] = c[0]; a[o + 5] = c[1]; a[o + 6] = c[2]; a[o + 8] = (i * 0.618) % 1; a[o + 11] = 0; });
  for (let i = 0; i < NM; i++) { const o = (NL + i) * 12; a[o] = i / NM; a[o + 1] = (i * 0.754877) % 1; a[o + 11] = 1; }

  // ---- the target
  // state: what the game reads (space.guide): the target's id (null: none), name, place (live, the game's
  // coordinates), how far its ground is from the duck (m); and the trail of star dust as it is drawn this frame:
  // trail.on 0..1 (how much of it shows; 0: none), trail.dir (its way from the duck, a unit vector of the game's
  // axes, straight to trail.id's middle), trail.len (m, from the duck to that world's ground). The trail lags the
  // target by a moment when the target changes (it fades out, then in again).
  const state = { id: null, name: '', pos: new THREE.Vector3(), dist: 0, trail: { on: 0, id: null, dir: new THREE.Vector3(0, 0, -1), len: 0 } };
  const point = { id: 'point', name: '', kind: 'point', u: new THREE.Vector3(), r: 0, found: false };
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const seen = new Float32Array(NL).fill(1);   // how much of each light shows (it fades when a world comes in front)
  let auto = null, target = null, shown = null, amount = 0;
  const weight = (p) => (p.kind === 'moon' || p.kind === 'planet' ? 1 : 1e4);   // the worlds to land on first, then the giant and the hole
  // once a frame, wherever the duck is (pU: the duck in the universe; to: space.guideTo)
  function choose(pU, to) {
    let t = null;
    if (to === null) t = null;
    else if (typeof to === 'string') t = places.find((p) => p.id === to && p.u) || null;
    else if (to && to.x !== undefined) { F.toUniverse(point.u.copy(to)); t = point; }
    else {
      // the nearest world not visited yet; it gives way only to one a third nearer (no flipping back and forth)
      let bd = 1e30;
      for (const p of lit) { if (p.found || p.locked) continue; const d = Math.max(pU.distanceTo(p.u) - p.r, 0) * weight(p); if (d < bd) { bd = d; t = p; } }
      if (auto && !auto.found && t !== auto && bd > 0.65 * Math.max(pU.distanceTo(auto.u) - auto.r, 0) * weight(auto)) t = auto;
      auto = t;
    }
    target = t;
    if (t) { state.id = t.id; state.name = t.name; F.toGame(state.pos.copy(t.u)); state.dist = Math.max(pU.distanceTo(t.u) - t.r, 0); }
    else { state.id = null; state.name = ''; state.dist = 0; }
  }
  // camU, pU: the camera and the duck in the universe; P: the player; on: how much of space shows (0..1);
  // low: 0 when the duck is down on a world's ground (the trail would run into it), 1 in flight
  function update(dt, camU, pU, P, camera, on, low) {
    for (let i = 0; i < NL; i++) {
      const p = lit[i], o = i * 12;
      v.copy(p.u).sub(camU);
      // is a world in the way? (the line from the camera to the place's middle, against every other ball)
      const D = v.length(); let hid = false;
      for (const B of balls) {
        if (B.c === p.u) continue;
        w.copy(B.c).sub(camU); const t = w.dot(v) / D;
        if (t > 0 && t < D && w.lengthSq() - t * t < B.r * B.r) { hid = true; break; }
      }
      if (p.locked) hid = true;   // a place that is still closed has no light and no name
      p.hidden = hid;
      seen[i] += ((hid ? 0 : 1) - seen[i]) * Math.min(1, dt * 6);
      F.dirToGame(v);
      a[o] = v.x; a[o + 1] = v.y; a[o + 2] = v.z; a[o + 3] = radius[p.id] || p.r;
      a[o + 7] = p === target ? 2 : p.found ? 0 : 1;
      a[o + 9] = on * seen[i];
    }
    buf.needsUpdate = true;
    // the trail: it fades out, changes its target, fades in; none close to the target (it is there to be seen)
    let want = 0;
    if (shown && shown === target) {
      const D = pU.distanceTo(shown.u) - shown.r, near = Math.max(shown.r, 3000);
      want = on * low * Math.min(1, Math.max(0, (D - near) / (1.5 * near)));
    }
    amount += (want - amount) * Math.min(1, dt * (want > amount ? 1.6 : 4));
    if (shown !== target && amount < 0.02) { shown = target; amount = 0; }
    uGC.value.w = amount; state.trail.on = shown ? amount : 0; state.trail.id = shown ? shown.id : null;
    if (shown && amount > 0.004) {
      F.dirToGame(v.copy(shown.u).sub(pU)); const D = v.length(); v.multiplyScalar(1 / (D || 1));
      state.trail.dir.copy(v); state.trail.len = Math.max(D - shown.r, 1);
      w.copy(P.pos).sub(camera.position);
      const c = shown === point ? [0.9, 0.95, 1] : colOf(shown);
      uGA.value.set(w.x, w.y, w.z, Math.max(D - shown.r, 1));
      uGU.value.set(v.x, v.y, v.z, Math.max(6, 1.25 * w.length()));
      uGC.value.x = 0.45 + 0.55 * c[0]; uGC.value.y = 0.45 + 0.55 * c[1]; uGC.value.z = 0.45 + 0.55 * c[2];
    }
  }
  return { mesh, choose, update, state, tris: N * 2 };
}
