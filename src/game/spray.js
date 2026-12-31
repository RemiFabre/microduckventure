// ============================================================================
// Spray: when the duck skims the sea at speed, two plumes of water rise behind it, as behind a fast boat.
// A few hundred soft sprites, simulated on the CPU (a handful of floats each), drawn in one call.
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain } from '../world/terrain.js';
import { min, max, hypot } from '../core/math.js';

const V_SPRAY = /* glsl */`
${GLSL_COMMON}
in vec4 iP;   // position, size
in vec2 iL;   // age 0..1 (1 and over: not shown), seed
out vec2 vUv; out vec2 vL; out vec3 vWp;
void main() {
  vUv = position.xy; vL = iL;
  vec3 R = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), U = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float s = iL.x < 1. ? iP.w * (.5 + 1.35 * sqrt(iL.x)) : 0.;
  vec3 w = iP.xyz + (R * position.x + U * position.y) * s;
  vWp = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(w), 1.);
}`;
const F_SPRAY = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec2 vUv; in vec2 vL; in vec3 vWp;
void main() {
  float r = length(vUv); if (r > 1. || vL.x >= 1.) discard;
  // a puff with a few holes in it, brighter towards the sun
  float n = texture(uDetailTex, vUv * .11 + vL.y * 7.).a;
  float a = ss(1., .2, r) * ss(.0, .06, vL.x) * (1. - vL.x) * (1. - vL.x) * ss(.25, .75, n + .35 * (1. - r));
  a *= ss(1.2, 5., distance(vWp, uCam));   // nothing right on the lens
  vec3 V = normalize(vWp - uCam);
  vec3 c = vec3(.88, .95, 1.) * (1.1 * SKL + .55 * SUNC * (.5 + .5 * max(uSun.y, 0.))) + SUNC * .8 * pow(max(dot(V, uSun), 0.), 6.) + vec3(.12, .9, .78) * uNk.z * 1.5;   // (at night the sea glows where it is stirred)
  fragColor = vec4(c, min(a * .75, .7));
}`;

export function createSpray({ scene, Q }) {
  const N = Q.tier > 1 ? 96 : Q.tier > 0 ? 160 : 260;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 6), 6); buf.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iP', new THREE.InterleavedBufferAttribute(buf, 4, 0)); geo.setAttribute('iL', new THREE.InterleavedBufferAttribute(buf, 2, 4));
  geo.instanceCount = N; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mesh = new THREE.Mesh(geo, worldMaterial({ vert: V_SPRAY, frag: F_SPRAY, transparent: true, depthWrite: false }));
  mesh.frustumCulled = false; mesh.renderOrder = 26; mesh.visible = false; scene.add(mesh);
  const a = buf.array, vel = new Float32Array(N * 3), life = new Float32Array(N);
  for (let i = 0; i < N; i++) a[i * 6 + 4] = 1;
  let next = 0, acc = 0, live = 0, rs = 12345;
  const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296);
  const st = { amount: 0 };

  function update(dt, P) {
    const S = P.size, h = P.pos.y, sp = hypot(P.vel.x, P.vel.z), flying = P.mode === 'fly' || P.mode === 'jet';
    // how much: low over open water, and fast
    let k = 0;
    const top = 13 * S ** 0.6;
    if (flying && h > 0 && h < top && sp > 18 && terrain(P.pos.x, P.pos.z) < -1.5) k = (1 - h / top) ** 0.7 * min(1, (sp - 18) / 45);
    st.amount = k;
    if (k > 0) {
      acc += dt * k * N * 1.25;
      const fx = P.vel.x / sp, fz = P.vel.z / sp, rx = -fz, rz = fx, sc = S ** 0.6;
      while (acc >= 1) {
        acc -= 1;
        const i = next; next = (next + 1) % N;
        const side = rnd() < 0.5 ? -1 : 1, back = (rnd() - 0.3) * sp * dt, o = i * 6, out = (2 + 5 * rnd()) * sc, lat = (0.5 + 0.8 * rnd()) * S;
        a[o] = P.pos.x - fx * back + rx * side * lat; a[o + 1] = 0.15 * sc; a[o + 2] = P.pos.z - fz * back + rz * side * lat;
        a[o + 3] = (0.16 + 0.3 * rnd()) * sc * (0.8 + 0.5 * k); a[o + 4] = 0; a[o + 5] = rnd();
        // thrown up and out, and carried along with the duck (it falls behind slowly, past the lens on both sides)
        const keep = 0.95 - 0.05 * rnd();
        vel[i * 3] = rx * side * out + P.vel.x * keep; vel[i * 3 + 1] = (3.5 + 6 * rnd()) * sc * (0.6 + 0.6 * k); vel[i * 3 + 2] = rz * side * out + P.vel.z * keep;
        life[i] = 0.55 + 0.5 * rnd();
      }
      live = N;
    } else acc = 0;
    if (!live) { mesh.visible = false; return; }
    mesh.visible = true; live = 0;
    const g = 13 * S ** 0.3, drag = Math.exp(-0.7 * dt);
    for (let i = 0; i < N; i++) {
      const o = i * 6; if (a[o + 4] >= 1) continue;
      a[o + 4] += dt / life[i]; if (a[o + 4] >= 1) { a[o + 4] = 1; continue; }
      live++;
      vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] -= g * dt;
      a[o] += vel[i * 3] * dt; a[o + 1] = max(a[o + 1] + vel[i * 3 + 1] * dt, 0.05); a[o + 2] += vel[i * 3 + 2] * dt;
    }
    buf.needsUpdate = true;
  }
  return { mesh, update, st };
}
