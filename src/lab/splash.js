import * as THREE from 'three';
import { G, GLSL_COMMON } from '../core/shaderlib.js';
import { max, min, hypot, sin, PI } from '../core/math.js';

const N = 3200;
const V_DROP = /* glsl */`
${GLSL_COMMON}
uniform vec3 uC; uniform float uAge; uniform float uS;
in vec4 iD; out vec2 vUv; out float vA; out vec3 vW;
void main() {
  // iD: x the way round, y crown (< .7) or column, z speed, w size
  float col = step(.62, iD.y), a = iD.x * 6.2831853;
  float sp = mix(8. + 10. * iD.z, 10. + 10. * iD.z, col) * sqrt(uS);         // m/s, the crown out and up, the column up
  vec3 dir = col > .5 ? normalize(vec3(cos(a) * .12 * iD.z, 1., sin(a) * .12 * iD.z)) : normalize(vec3(cos(a), .6 + .4 * iD.z, sin(a)));   // (a wide crown, 2 to 20 m high at scale 4; the column 13 to 50 m: it stays in the picture)
  float g = 9.8 * sqrt(uS) * .8, t = uAge * (.8 + .4 * iD.w);
  vec3 p = uC + vec3(cos(a), 0., sin(a)) * (col > .5 ? 1.2 : 4.) * uS + dir * sp * t; p.y -= .5 * g * t * t;
  float alive = step(0., p.y + 1.) * step(0., t); vW = p;
  vec4 mv = viewMatrix * vec4(p, 1.);
  float sz = (.18 + .55 * iD.w) * sqrt(uS) * (1. + .5 * t);   // (small and crisp: big soft ones read as smoke)
  mv.xy += position.xy * sz;
  vUv = position.xy; vA = alive * clamp(1. - t / (2.2 * sqrt(uS) + 1.), 0., 1.) * smoothstep(2., 8., -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const F_DROP = /* glsl */`
${GLSL_COMMON}
in vec2 vUv; in float vA; in vec3 vW;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float d = clamp(length(vUv), 0., 1.), a = clamp((1. - d * d) * (1.2 - d) * vA, 0., 1.);
  // lit like the game's spray: white water in the sun, brighter towards it (a fixed white looked grey against the sky)
  vec3 V = normalize(vW - uCam);
  vec3 c = vec3(.88, .95, 1.) * (1.1 * SKL + .55 * SUNC * (.5 + .5 * max(uSun.y, 0.))) + SUNC * .8 * pow(max(dot(V, uSun), 0.), 6.);
  fragColor = vec4(applyMedium(c, vW) * a, a);
}`;
// the ring of foam running out over the sea
const V_RING = /* glsl */`
${GLSL_COMMON}
uniform vec3 uC; uniform float uR; out vec2 vL; out vec3 vW;
void main() { vL = position.xz; vW = uC + vec3(position.x * uR, 1., position.z * uR); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`;
const F_RING = /* glsl */`
${GLSL_COMMON}
uniform float uFade; uniform float uT; in vec2 vL; in vec3 vW;
layout(location = 0) out highp vec4 fragColor;
void main() {
  float r = length(vL), band = ss(.78, .95, r) * ss(1., .96, r);
  float n = h21(floor(vL * 60. + uT)) * .5 + .5;
  float a = band * uFade * (.4 + .6 * n);
  vec3 col = applyMedium(vec3(.9, .96, 1.) * (1.1 * SKL + .55 * SUNC * (.5 + .5 * max(uSun.y, 0.))), vW);
  fragColor = vec4(col * a, a);
}`;

export function createBigSplash({ scene, boat, P }) {
  const st = { on: false, age: 0, x: 0, z: 0, s: 1, hits: 0, lift: 0, camK: 0, camWas: false };
  const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
  const U = { ...G, uC: { value: new THREE.Vector3() }, uAge: { value: 0 }, uS: { value: 1 }, uR: { value: 1 }, uFade: { value: 0 } };
  const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
  { const a = new Float32Array(N * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); q.setAttribute('iD', new THREE.InstancedBufferAttribute(a, 4)); q.instanceCount = N; }
  const drops = new THREE.Mesh(q, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_DROP, fragmentShader: F_DROP, uniforms: U, ...PREMUL }));
  drops.frustumCulled = false; drops.renderOrder = 24; drops.visible = false; scene.add(drops);
  const ring = new THREE.Mesh(new THREE.CircleGeometry(1, 96).rotateX(-PI / 2), new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_RING, fragmentShader: F_RING, uniforms: U, ...PREMUL }));
  ring.frustumCulled = false; ring.renderOrder = 4; ring.visible = false; scene.add(ring);
  const api = { st, on: {} };
  api.hit = (x, z, s) => {
    st.on = true; st.age = 0; st.x = x; st.z = z; st.s = Math.max(0.4, Math.min(5, s)); st.hits++; st.lift = 0; if (st.s > 1.5) st.camK = Math.max(st.camK, 0.01);
    U.uC.value.set(x, 0, z); U.uS.value = st.s; drops.visible = ring.visible = true;
    api.on.hit?.(st.s);
  };
  api.update = (dt) => {
    // a big one: the camera steps back and up for a moment, so that the crown is in the picture (from the boat's own
    // camera, 6 m behind the deck, it rose out of view), then comes back
    if (P && P.cam && P.cam.fx && (st.camK > 0 || st.camWas)) {
      const want = st.on && st.s > 1.5 && st.age < 2.2 ? 1 : 0; st.camK += (want - st.camK) * Math.min(1, dt * (want ? 4 : 1.2));
      if (st.camK < 0.01 && !want) st.camK = 0;
      const X = P.cam.fx; X.dist = 1 + 2.5 * st.camK * Math.min(1, st.s / 3); X.up = 3 * st.camK * Math.min(1, st.s / 3); st.camWas = st.camK > 0;
    }
    if (!st.on) return;
    st.age += dt; U.uAge.value = st.age;
    const life = 2.2 * Math.sqrt(st.s) + 1.5;
    // the wave: out at 14 m/s per unit of scale, its foam fading as it widens
    const R = 6 * st.s + st.age * 14 * Math.sqrt(st.s); U.uR.value = R; U.uFade.value = Math.max(0, 1 - st.age / (life + 2));
    // what floats where the wave passes rides up on it (the moored boat): up to 1.6 m per unit of scale
    if (boat && boat.st && boat.st.moored && !boat.st.riding && boat.group) {
      const d = hypot(boat.st.x - st.x, boat.st.z - st.z), k = Math.exp(-Math.pow((d - R) / (3 + 2 * st.s), 2)) * U.uFade.value;
      st.lift = Math.max(st.lift, k); boat.group.position.y += 1.6 * st.s * k; boat.group.rotation.z += 0.25 * k * Math.sin(st.age * 6);
    }
    if (st.age > life + 2) { st.on = false; drops.visible = ring.visible = false; }
  };
  return api;
}
