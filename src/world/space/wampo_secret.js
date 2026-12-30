// ============================================================================
// Lake Wampo's secret, what is seen of it: a small golden bone the big dog keeps hidden at the root of an ear,
// 320 m up, and a glint over it that twinkles now and then, seen from the lake's shore. The game's side (finding it,
// the reward) is src/game/secret.js. Made with Lake Wampo (wampo.js), so nothing exists before a player comes near;
// once found it is no longer drawn. Two small meshes, one draw each, nothing worked out per frame but its place.
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';
import { dogTop } from './dog.js';

export const EAR_SPOT = [-0.34, 1.74];

// the bone: a shaft and two knobs at each end, along x, 1.3 m long (metres)
function boneGeometry() {
  const parts = [new THREE.CylinderGeometry(0.085, 0.085, 0.9, 12, 1).rotateZ(Math.PI / 2)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(new THREE.SphereGeometry(0.15, 14, 10).translate(sx * 0.5, 0, sz * 0.1));
  const pos = [], nrm = [];
  for (const g of parts) { const n = g.toNonIndexed(); pos.push(...n.attributes.position.array); nrm.push(...n.attributes.normal.array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  return g;
}
const BONE_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
uniform vec3 uAt; uniform vec3 uX, uY, uZ;
uniform vec4 uK;         // metres per pixel at 1 m, the twinkle 0..1, the burst's glow 0..1, how far the bone has risen (0..1, once found)
out vec3 vWp; out vec3 vN;
void main() {
  // it lies in the fur, turned a little across the ear, and rises as it is found
  float a = .6, c = cos(a), s = sin(a);
  vec3 p = position, n = normal;
  p = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z); n = vec3(c * n.x - s * n.z, n.y, s * n.x + c * n.z);
  p.y += .02 + uK.w * 2.6;
  vec3 w = uAt + uX * p.x + uY * p.y + uZ * p.z;
  vWp = w; vN = uX * n.x + uY * n.y + uZ * n.z;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * w, 1.);
}`;
const BONE_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec3 uY; uniform vec4 uSkyL; uniform vec4 uK;
in vec3 vWp; in vec3 vN;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN);
  vec3 alb = vec3(.92, .55, .08);
  float ndl = sat(dot(n, uSun) * .7 + .3);
  vec3 c = alb * (SUNC * .95 * ndl + uSkyL.rgb * (uSkyL.w * (.45 + .2 * dot(n, uY))) + vec3(.10, .06, .01) * (1. + uK.y * 3.));   // (a warm light of its own: it reads in the shade)
  c += vec3(1., .8, .4) * SUNC * 1.6 * pow(max(dot(n, normalize(uSun - rd)), 0.), 30.);       // gold: a bright, warm shine
  c += vec3(1., .7, .25) * .35 * pow(sat(1. + dot(n, rd)), 3.);
  fragColor = fin(throughAir(c, rd));
}`;

// the glint: a card that faces the camera, a bright core and four thin rays; at least 18 pixels wide from far
const GLINT_VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
uniform vec3 uAt; uniform vec3 uY;
uniform vec4 uK;
out vec2 vQ;
void main() {
  vQ = position.xy;
  // from far it floats higher (16 m at 3 km: the ear's rim hides the fold from the beach), and settles on the bone as one comes
  vec3 c = uAt + uY * (.55 + clamp(length(uAt) / 180., 0., 16.));
  float d = length(c);
  c -= c / max(d, 1e-3) * min(2.5, d * .08);                   // (a little towards the camera: never lost in the fur)
  float sz = max(.9 + uK.z * 1.4, uK.x * d * (18. + 22. * uK.y));   // metres; from far, 18 to 40 pixels
  vec3 v = mat3(viewMatrix) * c;
  v.xy += position.xy * sz * (1. + uK.y * .5);
  gl_Position = projectionMatrix * vec4(v, 1.);
}`;
const GLINT_FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
uniform vec4 uK; uniform float uD;   // how far the camera is (m)
in vec2 vQ;
void main() {
  vec2 q = vQ; float r = length(q);
  float core = exp(-r * r * 34.), halo = exp(-r * r * 8.) * .4;
  float rays = (exp(-abs(q.x) * 70.) + exp(-abs(q.y) * 70.)) * sat(1. - r);
  float i = (core + halo) * (.75 + .55 * uK.y + .6 * uK.z) + rays * (.15 + .85 * uK.y + .8 * uK.z);
  if (i < .003) discard;
  fragColor = vec4(mix(vec3(1., .86, .55), vec3(1., .78, .32), ss(60., 600., uD)) * i * mix(.55, 1.9, ss(4., 30., uD)), 1.);   // (softer right by it; a deeper gold from far, to stand out on the fur)
}`;

// lake axes (dogO, dx, m, dz, S: as wampo.js has them), the lake's level (V.lake), the sky's light uniform, the shared uniforms
export function createSecretMesh(U, { dogO, dx, dz, m, S, lake, uSkyL }) {
  const X = EAR_SPOT[0] * S, Z = EAR_SPOT[1] * S, H = dogTop(EAR_SPOT[0], EAR_SPOT[1]) * S - (X * X + Z * Z) / (2 * lake);
  const at = dogO.clone().addScaledVector(dx, X).addScaledVector(dz, Z).addScaledVector(m, H);   // the universe
  const u = { ...U, uAt: { value: new THREE.Vector3() }, uX: { value: new THREE.Vector3() }, uY: { value: new THREE.Vector3() }, uZ: { value: new THREE.Vector3() },
    uSkyL, uK: { value: new THREE.Vector4() }, uD: { value: 0 } };
  const bone = new THREE.Mesh(boneGeometry(), worldMaterial({ vert: BONE_VERT, frag: BONE_FRAG, uniforms: u }));
  const quad = new THREE.PlaneGeometry(2, 2); quad.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  const glint = new THREE.Mesh(quad, worldMaterial({ vert: GLINT_VERT, frag: GLINT_FRAG, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const group = new THREE.Group(); group.name = 'wampo secret';
  for (const o of [bone, glint]) { o.frustumCulled = false; o.visible = false; group.add(o); }
  bone.name = 'wampo bone'; glint.name = 'wampo glint'; glint.renderOrder = 5;
  // the skull, as a ball a little smaller than the dog's own (dog.js): from where it stands between the camera and the glint,
  // the glint is not drawn (from far it is drawn over the fur, so this keeps it from showing through the head)
  const skull = dogO.clone().addScaledVector(dz, 1.76 * S).addScaledVector(m, 0.43 * S - (1.76 * S) ** 2 / (2 * lake)), skullR = 0.28 * S;
  const w = new THREE.Vector3();
  function behindSkull(camU) {
    const L = v.copy(at).sub(camU).length(); v.divideScalar(L);
    const t = w.copy(skull).sub(camU).dot(v); if (t <= 0 || t >= L) return false;
    return w.copy(camU).addScaledVector(v, t).distanceTo(skull) < skullR;
  }
  const v = new THREE.Vector3();
  let burst = 0, gone = false;
  // each frame: F (the frame's maps), the camera (universe), metres per pixel at 1 m, the time, found (the game says)
  function update(F, camU, fovK, time, dt, found) {
    if (found && burst <= 0) gone = true;
    const d = camU.distanceTo(at), seen = d < 60 || !behindSkull(camU), show = !gone && d < 7000 && seen;
    bone.visible = !gone && d < 900; glint.visible = show;
    // from far the dog's own head would hide it (its fold lies behind the ear's rim from the beach): drawn over the fur then
    glint.material.depthTest = d < 60;
    if (!bone.visible && !show) return;
    if (burst > 0) { burst = Math.max(0, burst - dt / 2.2); if (burst === 0) gone = true; }
    const ph = (time * 0.42) % 1, tw = Math.max(0, 1 - Math.abs(ph - 0.5) * 9);   // a twinkle every 2.4 s, a quarter of a second long
    F.dirToGame(v.copy(at).sub(camU)); u.uAt.value.copy(v);
    F.dirToGame(u.uX.value.copy(dx)); F.dirToGame(u.uY.value.copy(m)); F.dirToGame(u.uZ.value.copy(dz));
    u.uK.value.set(fovK, tw * tw, Math.sin(burst * Math.PI), burst > 0 ? 1 - burst * burst : 0);
    u.uD.value = d;
  }
  return { group, at, update, burst() { burst = 1; } };
}
