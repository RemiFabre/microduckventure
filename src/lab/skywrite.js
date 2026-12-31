// ============================================================================
// EXPERIMENTAL (MicroDuckventure lab, idea 21 of the ideas page, batch 2): leave your mark.
// Held, the X key (or the Smoke button on a phone) leaves a trail of white smoke in the air behind the duck,
// whatever it rides: write in the sky, draw loops round the clouds, a line across space. The smoke widens and
// fades in about a minute. On the other worlds the duck's feet and the wheels leave tracks in the dust by themselves,
// which stay there (the last 2,400 marks).
// Everything is in the game's coordinates, which jump when space re-bases itself near a world: the lab wraps
// player.warp so that every puff and every mark moves with it. Two draws at most; only the new puffs are uploaded.
//   const sky = createSkywrite({ scene, P, player, terrain, isAway }); sky.frame(I) (input), sky.update(dt, camera, away)
// ============================================================================
import * as THREE from 'three';
import { G, GLSL_COMMON } from '../core/shaderlib.js';
import { max, min, hypot, sin, cos } from '../core/math.js';

const NP = 4000;   // puffs of smoke
const NM = 2400;   // marks in the dust
const TRACKS = false;   // (off: on the small worlds the tracks read as dark round blots in a line behind the duck, a
                       // giant's 12 m wide; the code stays, for a lighter, smaller version)
const LIFE = 70;   // seconds a puff lives

const V_PUFF = /* glsl */`
${GLSL_COMMON}
uniform float uNow;
in vec4 iP; in float iS; out vec2 vUv; out float vA; out vec3 vW;
void main() {
  float age = uNow - iP.w, k = age / ${LIFE.toFixed(1)};
  vec3 wp = iP.xyz + vec3(.25, .35, .15) * age;                  // a slow drift up and with the breeze
  vec4 mv = viewMatrix * vec4(wp, 1.);
  float sz = (2.2 + 9. * sqrt(max(k, 0.))) * iS;
  mv.xy += position.xy * sz;
  vUv = position.xy; vW = wp;
  vA = step(0., age) * step(age, ${LIFE.toFixed(1)}) * min(1., age * 4.) * (1. - smoothstep(.6, 1., k)) * smoothstep(1.5, 6., -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const F_PUFF = /* glsl */`
${GLSL_COMMON}
in vec2 vUv; in float vA; in vec3 vW;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float d = clamp(length(vUv), 0., 1.), a = clamp((1. - d * d) * (1.25 - d) * vA * .9, 0., 1.);
  // lit like the game's clouds and spray (a fixed white looked grey against the sky)
  vec3 V = normalize(vW - uCam);
  vec3 col = applyMedium(vec3(.95, .97, 1.) * (1.1 * SKL + .55 * SUNC * (.5 + .5 * max(uSun.y, 0.))) + SUNC * .5 * pow(max(dot(V, uSun), 0.), 6.), vW);
  fragColor = vec4(col * a, a);
}`;
const V_MARK = /* glsl */`
precision highp float;
in vec4 iM; in vec4 iN; out vec2 vUv; out float vA;
void main() {
  // a flat oval on the ground: iM xyz its centre, w its heading; iN xyz the ground's up, w its size
  vec3 up = normalize(iN.xyz), f0 = abs(up.y) < .95 ? vec3(0., 1., 0.) : vec3(1., 0., 0.);
  vec3 s = normalize(cross(f0, up)), t = cross(up, s);
  vec3 fw = s * cos(iM.w) + t * sin(iM.w), sd = cross(up, fw);
  vec3 wp = iM.xyz + (sd * position.x * .55 + fw * position.y) * iN.w;
  vUv = position.xy; vA = step(.001, iN.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`;
const F_MARK = /* glsl */`
precision highp float; in vec2 vUv; in float vA;
layout(location = 0) out highp vec4 fragColor;
void main() { float d = clamp(length(vUv), 0., 1.), a = (1. - smoothstep(.5, 1., d)) * .62 * vA; fragColor = vec4(0., 0., 0., a); }`;

export function createSkywrite({ scene, P, player, terrain }) {
  const st = { on: false, puffs: 0, marks: 0, held: false, lastP: new THREE.Vector3(), has: false, stepD: 0, side: 1 };
  const api = { st, on: {} };
  const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  // the smoke
  const pA = new Float32Array(NP * 4).fill(0), pS = new Float32Array(NP); for (let i = 0; i < NP; i++) { pA[i * 4 + 3] = -1e6; pS[i] = 0.75 + 0.5 * Math.random(); }
  const pg = quad(), pAttr = new THREE.InstancedBufferAttribute(pA, 4); pAttr.setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('iP', pAttr); pg.setAttribute('iS', new THREE.InstancedBufferAttribute(pS, 1)); pg.instanceCount = NP;
  const U = { ...G, uNow: { value: 0 } };
  const puffs = new THREE.Mesh(pg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_PUFF, fragmentShader: F_PUFF, uniforms: U, ...PREMUL }));
  puffs.frustumCulled = false; puffs.renderOrder = 23; puffs.visible = false; scene.add(puffs);
  // the tracks
  const mA = new Float32Array(NM * 4), mN = new Float32Array(NM * 4);
  const mg = quad(), mAttr = new THREE.InstancedBufferAttribute(mA, 4), nAttr = new THREE.InstancedBufferAttribute(mN, 4); mAttr.setUsage(THREE.DynamicDrawUsage); nAttr.setUsage(THREE.DynamicDrawUsage);
  mg.setAttribute('iM', mAttr); mg.setAttribute('iN', nAttr); mg.instanceCount = NM;
  const marks = new THREE.Mesh(mg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_MARK, fragmentShader: F_MARK, ...PREMUL, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); // (double-sided: laid flat, the quad faces down)
  marks.frustumCulled = false; marks.renderOrder = 3; marks.visible = false; scene.add(marks);
  let pi = 0, mi = 0, lastPuffT = -1e6;
  const v = new THREE.Vector3(), q0 = new THREE.Vector3();

  // space re-bases the game's coordinates near a world: every puff and mark moves with it
  const w0 = player.warp;
  player.warp = (q, t) => {
    w0(q, t);
    for (let i = 0; i < NP; i++) { if (pA[i * 4 + 3] < U.uNow.value - LIFE) continue; v.fromArray(pA, i * 4).applyQuaternion(q).add(t); v.toArray(pA, i * 4); }
    for (let i = 0; i < NM; i++) { if (mN[i * 4 + 3] <= 0) continue; v.fromArray(mA, i * 4).applyQuaternion(q).add(t); v.toArray(mA, i * 4); v.fromArray(mN, i * 4).applyQuaternion(q); v.toArray(mN, i * 4); }
    pAttr.needsUpdate = true; mAttr.needsUpdate = true; nAttr.needsUpdate = true;
    st.lastP.applyQuaternion(q).add(t);
  };

  // the game wraps the duck round its periodic Earth: the smoke and the tracks move with it
  const s0 = player.shift;
  player.shift = (dx, dz) => {
    s0(dx, dz);
    for (let i = 0; i < NP; i++) { pA[i * 4] += dx; pA[i * 4 + 2] += dz; }
    for (let i = 0; i < NM; i++) { mA[i * 4] += dx; mA[i * 4 + 2] += dz; }
    pAttr.needsUpdate = mAttr.needsUpdate = true; st.lastP.x += dx; st.lastP.z += dz;
  };
  function puff(p, now) { const j = pi++ % NP; pA[j * 4] = p.x; pA[j * 4 + 1] = p.y; pA[j * 4 + 2] = p.z; pA[j * 4 + 3] = now; st.puffs++; lastPuffT = now; }
  function mark(x, y, z, yaw, size) { const j = mi++ % NM; mA[j * 4] = x; mA[j * 4 + 1] = y; mA[j * 4 + 2] = z; mA[j * 4 + 3] = -yaw; mN[j * 4] = 0; mN[j * 4 + 1] = 1; mN[j * 4 + 2] = 0; mN[j * 4 + 3] = size; st.marks++; }

  api.frame = (held) => { st.held = !!held; };
  api.update = (dt, camera, away, menu) => {
    const now = G.uTime.value; U.uNow.value = now;
    // the smoke, from behind the duck (behind its tail, along its way), every metre or so (at most 10 a frame)
    let dirty = false;
    if (st.held && !menu) {
      const sp = hypot(P.vel.x, P.vel.y, P.vel.z), s = max(1, P.size || 1);
      if (sp > 0.05) v.copy(P.vel).multiplyScalar(1 / sp); else v.set(Math.sin(P.yaw), 0, -Math.cos(P.yaw));
      q0.copy(P.pos).addScaledVector(v, -1.2 * s);
      if (!st.has) { st.lastP.copy(q0); st.has = true; puff(q0, now); dirty = true; }
      const d = q0.distanceTo(st.lastP), step = max(0.9 * s, d / 10);
      if (d > 50000) { st.lastP.copy(q0); }           // (a jump of the game's: start again from here)
      else if (d >= step) { const n = min(10, Math.floor(d / step)); for (let i = 1; i <= n; i++) { v.lerpVectors(st.lastP, q0, i / n); puff(v, now); } st.lastP.copy(q0); dirty = true; }
      else if (sp < 0.5 && now - lastPuffT > 0.25) { puff(q0, now); dirty = true; } // (hovering: a puff now and then, it billows in place)
    } else st.has = false;
    if (dirty) pAttr.needsUpdate = true;
    puffs.visible = now - lastPuffT < LIFE;
    // the tracks, on the other worlds: a footprint every stride, ruts behind the wheels (one behind the scooter, whose
    // two wheels run in line; two behind the others)
    if (TRACKS && away && (P.mode === 'walk' || P.mode === 'drive') && P.grounded !== false) {
      const sp = hypot(P.vel.x, P.vel.z), s = max(1, P.size || 1);
      st.stepD += sp * dt;
      const stride = P.mode === 'drive' ? 0.45 : 0.42 * s;
      if (sp > 0.4 && st.stepD > stride) {
        st.stepD = 0; const fx = Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = -fz, rz = fx;
        if (P.mode === 'drive') { const ruts = P.veh && P.veh.kind === 'scooter' ? [0] : [-0.75, 0.75]; st.ruts = ruts.length; for (const o of ruts) { const x = P.pos.x + rx * o - fx * 1.2, z = P.pos.z + rz * o - fz * 1.2; mark(x, terrain(x, z) + 0.05, z, P.yaw, 0.7); } }
        else { st.side = -st.side; const x = P.pos.x + rx * 0.14 * s * st.side, z = P.pos.z + rz * 0.14 * s * st.side; mark(x, terrain(x, z) + 0.05, z, P.yaw, 0.3 * s); }
        mAttr.needsUpdate = true; nAttr.needsUpdate = true;
      }
    }
    marks.visible = st.marks > 0;
  };
  api.clear = () => { pA.fill(0); for (let i = 0; i < NP; i++) pA[i * 4 + 3] = -1e6; mN.fill(0); pAttr.needsUpdate = mAttr.needsUpdate = nAttr.needsUpdate = true; st.marks = 0; lastPuffT = -1e6; };
  return api;
}
