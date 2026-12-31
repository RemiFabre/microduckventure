import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { TERRAIN_GLSL } from '../world/terrain.js';

const V = /* glsl */`
${GLSL_COMMON}${TERRAIN_GLSL}
uniform vec3 uCR, uCU;
uniform float uBox;
out vec2 vUv; flat out float vA;
float hu(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return float(x) * (1. / 4294967296.); }
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  uint u = uint(gl_InstanceID) * 6u + 17u; float t = uTime, s = hu(u + 3u);
  // its place: a slow wander inside the wrapping square
  vec2 p = vec2(hu(u), hu(u + 1u)) * uBox + 1.6 * vec2(sin(t * (.21 + .2 * s) + s * 40.), cos(t * (.17 + .15 * s) + s * 60.));
  p = uCam.xz + (fract((p - uCam.xz) / uBox + .5) - .5) * uBox;
  TerrainOut T = terrainD(p);
  float y = T.h + .5 + 2.6 * hu(u + 2u) + .5 * sin(t * (.6 + .5 * s) + s * 9.);
  vec3 w = vec3(p.x, y, p.y);
  // where: on land, meadows (not the beach, not high up, not on steep rock); when: the evening and the night
  float d = distance(w, uCam), on = ss(1.5, 4., T.h) * ss(170., 110., T.h) * ss(.55, .35, length(T.g)) * T.land;
  float dh = distance(w.xz, uCam.xz);   // (faded by the distance along the ground: from the follow camera, up behind the duck, they show below)
  float a = uNk.w * on * ss(uBox * .5, uBox * .34, dh) * ss(.6, 2., d) * ss(140., 70., d);
  // the blink: a glow that swells and fades, then a rest
  float bl = pow(max(sin(t * (1.1 + 1.3 * hu(u + 4u)) + s * 30.), 0.), 3.);
  a *= .15 + .85 * bl;
  if (a < .01) { gl_Position = vec4(2., 2., 2., 1.); return; }
  // never smaller than a couple of pixels: far ones grow and dim instead of flickering
  float px = d * 2. * length(uCU) * uRes.w, wd = max(.14, px * 2.8);
  a *= min(.14 / wd, 1.) * .35 + .65;
  vec3 v = w + (normalize(uCR) * q.x + normalize(uCU) * q.y) * wd;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(v), 1.);
  vUv = q; vA = a;
}`;
const F = /* glsl */`
precision highp float;
layout(location = 0) out highp vec4 fragColor;
in vec2 vUv; flat in float vA;
void main() { float r = dot(vUv, vUv); if (r > 1.) discard; fragColor = vec4(vec3(1.3, 1.9, .35) * vA * (exp(-r * 9.) * 3.2 + exp(-r * 2.5) * .4), 0.); }`;

export function createFireflies({ Q, scene, camU }) {
  const N = Q.tier > 1 ? 70 : Q.tier ? 140 : 240, BOX = Q.tier > 1 ? 50 : 70;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); geo.setIndex([0, 1, 2, 1, 3, 2]);
  geo.instanceCount = N; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const mesh = new THREE.Mesh(geo, worldMaterial({ vert: V, frag: F, uniforms: { ...camU, uBox: { value: BOX } }, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false; mesh.renderOrder = 22; mesh.visible = false; scene.add(mesh);
  // shown only when it can be seen: the Earth, out of the water, low over the land, at dusk or at night
  function update(lamps, away, camY, groundY) {
    mesh.visible = lamps > 0.01 && !away && camY > 0 && camY - Math.max(groundY, 0) < 120;
  }
  return { mesh, update, stats: () => ({ fireflies: mesh.visible ? N : 0, calls: mesh.visible ? 1 : 0 }) };
}
