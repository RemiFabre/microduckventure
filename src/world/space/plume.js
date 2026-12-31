import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';

const NP = 16;
const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec2 aQ;             // up the plume 0..1, across it -1..1
uniform vec3 uBase;     // its foot, counted from the camera
uniform vec3 uAxis;     // up
uniform vec4 uPlume;    // height, radius at the foot, radius at the top, amount
out vec2 vQ;
void main() {
  float h = aQ.x;
  vec3 c = uBase + uAxis * (h * uPlume.x);
  vec3 side = normalize(cross(uAxis, c) + vec3(1e-6));
  // it leans and sways a little more the higher it is
  c += side * (uPlume.z * .5 * h * h * sin(uTime * .05 + h * 2.1)) + cross(side, uAxis) * (uPlume.z * .35 * h * h);
  vec3 p = c + side * (aQ.y * mix(uPlume.y, uPlume.z, pow(h, .65)));
  float d = length(p); p *= squeeze(d) / d;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.);
  vQ = aQ;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vQ;
uniform vec4 uPlume;
float sparks(vec2 q) {
  vec2 c = floor(q), f = fract(q);
  float h = hs(c.x * 17.3 + c.y * 71.7), h2 = hs(h * 91.3 + 3.1), h3 = hs(h2 * 37.1 + 1.7);
  vec2 d = f - (vec2(h, h2) * .6 + .2);
  return step(.62, h3) * exp(-dot(d, d) * 60.) * (.4 + .6 * h2);
}
void main() {
  float h = sat(vQ.x), x = clamp(vQ.y, -1., 1.);   // (kept inside their range: under 4x MSAA a quad thinner than a pixel gets its varyings from far outside it)
  // smoke: billows that rise, ragged at the edges, thinner towards the top
  float up = uTime * .012;
  float n = texture(uDetailTex, vec2(x * .21 + .1 * h, h * .55 - up)).b * .6 + texture(uDetailTex, vec2(x * .47 + .3, h * 1.3 - up * 1.8)).g * .4;
  float n2 = texture(uDetailTex, vec2(x * 1.1 - .2, h * 3.1 - up * 3.)).a;
  float xr = x * (1. + .5 * (n - .5)) + .22 * (n2 - .5);                        // the edges billow in and out
  float round = sat(1. - xr * xr);
  float dens = ss(.12, .8, round * (.35 + 1.1 * n)) * ss(0., .04, h) * ss(1., .35, h);
  // the lake's light on it: fire low down, a dull red half way, ash grey above
  vec3 fire = mix(vec3(1., .46, .10), vec3(.75, .17, .04), ss(0., .55, h)) * (3. * exp(-h * 9.) + .5 * exp(-h * 3.2)) * (.5 + n);
  vec3 ash = vec3(.10, .085, .085) * (.45 + 1.1 * n2) * (.35 + .65 * h);
  float sp = sparks(vec2(x * 9., h * 46. - uTime * .7)) * ss(.32, .03, h) * round;
  float a = dens * uPlume.w;
  fragColor = vec4((fire + ash) * a + vec3(1., .62, .22) * (1.6 * sp * uPlume.w), a * (.3 + .6 * ss(.05, .5, h)));
}`;

// Down in the crater, where the plume is not drawn: embers that rise from the lake all around the duck. Like the
// space dust, they live in a box that follows the camera (120 m wide, laid along the volcano's own axes), so a few
// hundred are enough; each stays a pixel or two wide. One draw call.
const E_VERT = /* glsl */`
${GLSL_COMMON}
in vec4 iS;             // place in the box (0..1), a random number
uniform vec3 uAxis; uniform vec3 uE1; uniform vec3 uE2;   // up, and two ways across the lake
uniform vec3 uCamBox;   // the camera's place inside the box (0..1), worked out in double precision
uniform vec3 uCamL;     // the camera from the middle of the lake: along e1, up, along e2 (m)
uniform vec4 uEmb;      // the box's width, the lake's radius, amount
out vec2 vUv; out float vI;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.;
  float B = uEmb.x, rn = iS.w;
  vec3 s = iS.xyz;
  s.y += uTime * (.03 + .06 * rn);                                   // they rise, 5 to 14 m/s
  s.x += .018 * sin(uTime * (.4 + rn) + iS.y * 40.); s.z += .018 * cos(uTime * (.3 + .7 * rn) + iS.x * 40.);
  vec3 l = (fract(s - uCamBox + .5) - .5) * B;                       // from the camera, along the volcano's axes
  float h = uCamL.y + l.y, rad = length(uCamL.xz + l.xz), d = length(l);
  float on = uEmb.z * ss(0., 4., h) * ss(300., 120., h) * ss(uEmb.y * 1.1, uEmb.y * .85, rad) * ss(B * .5, B * .34, d) * ss(1.5, 5., d);
  if (on < .004) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec3 c = uE1 * l.x + uAxis * l.y + uE2 * l.z;
  float pix = 2. / (projectionMatrix[1][1] * uRes.y), s0 = .1 + .22 * rn, sz = max(s0, d * pix * 1.9);
  vec3 p = c + (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * q.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * q.y) * sz;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.);
  vUv = q;
  vI = on * (.5 + .5 * sin(uTime * (4. + 9. * rn) + iS.x * 60.)) * (.5 + rn) * min(1., s0 / sz + .35);
}`;
const E_FRAG = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; in float vI;
void main() { fragColor = vec4(vec3(1., .47, .12) * (5.5 * vI * exp(-dot(vUv, vUv) * 3.2)), 0.); }`;

// V: { footU: the middle of the lake in the universe (the plume's foot), axisU: up (unit), height, r0, r1, lakeR: the lake's
// radius, embers: how many }; F: the frame
export function createPlume(U, F, V) {
  const V3 = THREE.Vector3, fade = V.fade || [4000, 9000];   // fade: gone nearer to the axis than the first, whole past the second (m)
  const q = new Float32Array((NP + 1) * 4), idx = [];
  for (let i = 0; i <= NP; i++) { q[i * 4] = q[i * 4 + 2] = i / NP; q[i * 4 + 1] = -1; q[i * 4 + 3] = 1; }
  for (let i = 0; i < NP; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NP + 1) * 6), 3));
  g.setAttribute('aQ', new THREE.BufferAttribute(q, 2)); g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new V3(), 1e12);
  const uBase = { value: new V3() }, uAxis = { value: new V3(0, 1, 0) }, uPlume = { value: new THREE.Vector4(V.height, V.r0, V.r1, 0) };
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: { ...U, uBase, uAxis, uPlume }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false;
  // the embers over the lake
  const NE = V.embers || 420, EB = 120, eg = new THREE.InstancedBufferGeometry(), S = new Float32Array(NE * 4);
  let seed = 4242; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < NE * 4; i++) S[i] = rnd();
  eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); eg.setIndex([0, 1, 2, 1, 3, 2]);
  eg.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 4)); eg.instanceCount = NE; eg.boundingSphere = new THREE.Sphere(new V3(), 1e12);
  const e1U = new V3().crossVectors(V.axisU, Math.abs(V.axisU.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0)).normalize(), e2U = new V3().crossVectors(V.axisU, e1U);
  const lakeR = V.lakeR || 500;
  const uE1 = { value: new V3() }, uE2 = { value: new V3() }, uEAxis = { value: new V3(0, 1, 0) }, uCamBox = { value: new V3() }, uCamL = { value: new V3() }, uEmb = { value: new THREE.Vector4(EB, lakeR, 0, 0) };
  const embers = new THREE.Mesh(eg, worldMaterial({ vert: E_VERT, frag: E_FRAG, uniforms: { ...U, uAxis: uEAxis, uE1, uE2, uCamBox, uCamL, uEmb }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  embers.frustumCulled = false; embers.renderOrder = 7; embers.visible = false;
  const md = (x) => { x /= EB; return x - Math.floor(x); };
  const a = new V3(), b = new V3();
  const ss = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  // camU: the camera in the universe; camera: the game's
  function update(camera, camU) {
    a.copy(camU).sub(V.footU); const dist = a.length();
    if (dist > 1.2e6) { mesh.visible = embers.visible = false; return; }
    const t = a.dot(V.axisU), perp = Math.sqrt(Math.max(0, dist * dist - t * t));
    // the embers: for a duck in the crater, near the lake
    const em = ss(1.2 * lakeR + 90, 1.2 * lakeR, perp) * ss(420, 320, t) * ss(-60, -20, t);
    embers.visible = em > 0.004;
    if (embers.visible) {
      const x = a.dot(e1U), z = a.dot(e2U);
      uCamBox.value.set(md(x), md(t), md(z)); uCamL.value.set(x, t, z); uEmb.value.z = em;
      F.dirToGame(uEAxis.value.copy(V.axisU)); F.dirToGame(uE1.value.copy(e1U)); F.dirToGame(uE2.value.copy(e2U));
    }
    // gone within 4 km of the axis (from there it would be a wall of light), and when looked at along it
    const amount = ss(fade[0], fade[1], perp) * ss(0.985, 0.9, Math.abs(t) / Math.max(dist, 1)) * ss(1.2e6, 5e5, dist);
    mesh.visible = amount > 0.004; if (!mesh.visible) return;
    F.toGame(b.copy(V.footU)).sub(camera.position); uBase.value.copy(b);
    F.dirToGame(uAxis.value.copy(V.axisU));
    uPlume.value.w = amount;
  }
  return { mesh, embers, update, tris: NP * 2 + NE * 2 };
}
