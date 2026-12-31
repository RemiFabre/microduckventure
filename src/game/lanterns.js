// ============================================================================
// Sky lanterns: from dusk to dawn, warm paper lanterns rise slowly from the villages near the duck, drift a little
// with the wind and climb out of sight, one after another. Something to fly up among at night, and warm lights seen
// from afar. One draw call, added light; every lantern's place comes from its number and the time (vertex shader:
// nothing is written per frame). They belong to the two villages nearest the camera (two slots that fade in and out
// when the nearest one changes, so nothing pops).
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';

const RISE = 150, TOP = 560;   // seconds for one lantern's climb, metres it climbs before it is gone

const V = /* glsl */`
${GLSL_COMMON}
uniform vec3 uCR, uCU;
uniform vec4 uV0, uV1;   // the two villages: x, z, ground height, fade
out vec2 vUv; flat out float vA; flat out float vF;
float hu(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return float(x) * (1. / 4294967296.); }
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  uint u = uint(gl_InstanceID) * 7u + 29u; float s = hu(u), t = uTime;
  vec4 V = (gl_InstanceID & 1) == 0 ? uV0 : uV1;
  float ph = fract(t / ${RISE}. + s);                        // where it is in its climb (0 lit on the ground .. 1 gone)
  float an = hu(u + 1u) * 6.2832, r = 12. + 95. * sqrt(hu(u + 2u));
  vec2 p = V.xy + r * vec2(cos(an), sin(an)) + vec2(.55, .25) * ph * 90. + 3. * vec2(sin(t * .3 + s * 20.), cos(t * .23 + s * 30.)) * ph;
  vec3 w = vec3(p.x, V.z + 2. + ph * ${TOP}. * (.8 + .4 * hu(u + 3u)), p.y);
  float d = distance(w, uCam);
  float a = V.w * uNk.w * ss(0., .03, ph) * ss(1., .75, ph) * ss(6000., 3500., d) * ss(1., 4., d);
  if (a < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
  // a lantern is about 1.4 m wide and 1.9 m tall; never smaller than a few pixels (far ones grow and dim a little)
  float px = d * 2. * length(uCU) * uRes.w, wd = max(.7, px * 3.);
  a *= min(.7 / wd, 1.) * .3 + .7;
  vec3 v = w + normalize(uCR) * q.x * wd + normalize(uCU) * q.y * wd * 1.35;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(v), 1.);
  vUv = q; vA = a; vF = .85 + .15 * sin(t * (6. + 3. * s) + s * 40.);
}`;
const F = /* glsl */`
precision highp float;
layout(location = 0) out highp vec4 fragColor;
in vec2 vUv; flat in float vA; flat in float vF;
void main() {
  // the paper body (a rounded box, a little wider at the top), the flame's glow low inside it, a soft halo round it
  vec2 b = vec2(vUv.x / (.62 + .1 * vUv.y), vUv.y / .74);
  float body = 1. - smoothstep(.8, 1., max(abs(b.x), abs(b.y))), r = dot(vUv * vec2(1., .8), vUv * vec2(1., .8));
  float flame = exp(-dot(vUv - vec2(0., -.45), vUv - vec2(0., -.45)) * 9.);
  vec3 c = vec3(1.25, .55, .16) * body * (.7 + 1.4 * flame * vF) + vec3(1., .5, .18) * exp(-r * 3.) * .35;
  fragColor = vec4(c * vA, 0.);
}`;

export function createLanterns({ Q, scene, camU }, land, ground) {
  const N = Q.tier > 1 ? 56 : Q.tier ? 100 : 160;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); geo.setIndex([0, 1, 2, 1, 3, 2]);
  geo.instanceCount = N; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uV0 = { value: new THREE.Vector4() }, uV1 = { value: new THREE.Vector4() };
  const mesh = new THREE.Mesh(geo, worldMaterial({ vert: V, frag: F, uniforms: { ...camU, uV0, uV1 }, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false; mesh.renderOrder = 22; mesh.visible = false; scene.add(mesh);
  // the two slots: a village each (x, z, ground) and how much it shows; the nearest village fades in, the other out
  const S = [{ x: 0, z: 0, y: 0, f: 0, on: false }, { x: 0, z: 0, y: 0, f: 0, on: false }];
  let look = 0;
  function update(dt, lamps, away, under, cam) {
    mesh.visible = lamps > 0.01 && !away && !under && cam.y < 7000 && (S[0].f > 0.01 || S[1].f > 0.01 || (look -= dt) <= 0);
    if (lamps <= 0.01 || away) { S[0].f = S[1].f = 0; return; }
    if ((look -= dt) <= 0) {
      look = 0.5;
      const v = land.nearestVillage(cam.x, cam.z), want = v && v.d < 5000 ? v : null;
      let has = -1; if (want) for (let i = 0; i < 2; i++) if (S[i].on && Math.hypot(S[i].x - want.x, S[i].z - want.z) < 60) has = i;
      if (want && has < 0) { const i = S[0].f <= S[1].f ? 0 : 1; if (S[i].f < 0.02) { S[i].x = want.x; S[i].z = want.z; S[i].y = Math.max(ground(want.x, want.z), 0); S[i].on = true; has = i; } }
      for (let i = 0; i < 2; i++) S[i].want = i === has ? 1 : 0;
    }
    for (let i = 0; i < 2; i++) { const s = S[i]; s.f += ((s.want || 0) - s.f) * Math.min(1, dt / 3); }
    uV0.value.set(S[0].x, S[0].z, S[0].y, S[0].f); uV1.value.set(S[1].x, S[1].z, S[1].y, S[1].f);
  }
  return { mesh, update, slots: S, stats: () => ({ lanterns: mesh.visible ? N : 0, calls: mesh.visible ? 1 : 0 }) };
}
