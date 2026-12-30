// ============================================================================
// Jellyfish in open water, by day: translucent pale pink, lilac, blue and peach bells with trailing threads, gently
// pulsing, drifting in a square that wraps around the camera, between the sea floor and the surface near the duck's
// depth. Adapted from the night dive's glowing jellyfish (src/version/night_sea.js of this project): the same bell and
// crossed threads, here lit by the sun through the water (sunE, amb) and dimmed by it (exp(-SIG d)).
// One draw call, additive, no depth writes. Driven by motes.js (only under water).
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { terrain } from '../world/terrain.js';
import { min, max } from '../core/math.js';

const V_JF = /* glsl */`
${GLSL_COMMON}
in vec3 aJ;            // x: 0 bell, 1 thread; y: along (0 top .. 1 tip)
in vec4 iJ;            // x, z in the square, depth 0..1, seed
uniform vec2 uJB;      // square side, size
uniform vec2 uJY;      // the depths they drift between here
out vec3 vC; out vec3 vN; out vec3 vWp; flat out float vK;
void main() {
  float sd = iJ.w, B = uJB.x;
  vec2 base = iJ.xy * B + vec2(sin(uTime * .041 + sd * 30.), cos(uTime * .037 + sd * 21.)) * 6.;
  vec2 c = base + B * floor((uCam.xz - base) / B + .5);
  float size = uJB.y * (.55 + .8 * fract(sd * 9.1));
  vec3 ctr = vec3(c.x, mix(uJY.y, uJY.x, iJ.z) + sin(uTime * .35 + sd * 50.) * .8, c.y);
  float d = distance(ctr, uCam);
  float fade = ss(B * .5, B * .36, d) * ss(.8, 2.5, d) * ss(-.5, -2., ctr.y);
  if (fade <= .002) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float ph = uTime * (1.3 + .6 * fract(sd * 3.3)) + sd * 40., pulse = sin(ph);
  vec3 q = position;
  if (aJ.x < .5) { q.xz *= 1. + .13 * pulse; q.y *= 1. - .1 * pulse; }
  else { float v = aJ.y; q.x += sin(ph * .7 + v * 4. + q.z * 3.) * .22 * v; q.z += cos(ph * .6 + v * 3.5 + q.x * 3.) * .22 * v; }
  vec3 wp = ctr + q * size;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
  float h = fract(sd * 5.7);
  vec3 hue = h < .35 ? vec3(1., .48, .8) : h < .6 ? vec3(.74, .52, 1.) : h < .85 ? vec3(.5, .78, 1.) : vec3(1., .68, .48);
  // lit from above by the sun through the water, and by the water's own glow; dimmed by the water to the camera
  float L = sunE(ctr.y).g * .6 + amb(ctr, vec3(0., 1., 0.), 1.).g * .8;
  vC = hue * L * mix(vec3(exp(-SIG.g * d)), exp(-SIG * d), .4) * fade * (.85 + .3 * pulse) * (aJ.x < .5 ? 1. : .5 * (1. - aJ.y)); // (the water's tint eased a little, so the pink still reads)
  vC += vec3(1., .74, .30) * sonarLit(ctr) * fade * .5 * (aJ.x < .5 ? 1. : 1. - aJ.y);
  vN = normal; vWp = wp; vK = aJ.x;
}`;
const F_JF = /* glsl */`
${GLSL_COMMON}
layout(location = 0) out highp vec4 fragColor;
in vec3 vC; in vec3 vN; in vec3 vWp; flat in float vK;
void main() {
  vec3 V = normalize(uCam - vWp), n = normalize(vN);
  float rim = vK < .5 ? 1. - abs(dot(n, V)) : 1.;
  // a clear body with a bright rim, its crown catching the sun
  float a = vK < .5 ? .12 + 1.2 * rim * rim + .35 * sat(n.y) * sat(uSun.y) : .9;
  fragColor = vec4(min(vC * a, vec3(6.)), 0.);
}`;

function jellyGeometry() {
  const P = [], N = [], A = [], I = [];
  const RS = 12, RR = 5;
  for (let r = 0; r <= RR; r++) { // the bell: a dome (y 0 .. .55), open underneath
    const t = r / RR, phi = t * Math.PI * 0.5;
    for (let s = 0; s <= RS; s++) {
      const th = (s / RS) * Math.PI * 2, x = Math.sin(phi) * Math.cos(th), z = Math.sin(phi) * Math.sin(th), y = Math.cos(phi) * 0.55;
      P.push(x * 0.5, y, z * 0.5); N.push(x, Math.cos(phi), z); A.push(0, t, 0);
    }
  }
  for (let r = 0; r < RR; r++) for (let s = 0; s < RS; s++) { const a = r * (RS + 1) + s, b = a + RS + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const TH = 6, SEG = 8, L = 1.8; // the threads: thin crossed ribbons hanging from the rim
  for (let k = 0; k < TH; k++) {
    const th = (k / TH) * Math.PI * 2 + 0.3, rx = Math.cos(th) * 0.36, rz = Math.sin(th) * 0.36;
    for (const [ox, oz] of [[0.02, 0], [0, 0.02]]) {
      const b0 = P.length / 3;
      for (let i = 0; i <= SEG; i++) { const v = i / SEG, y = -v * L * (0.7 + 0.3 * ((k * 7) % 3) / 2); P.push(rx - ox, y, rz - oz, rx + ox, y, rz + oz); N.push(0, 0, 1, 0, 0, 1); A.push(1, v, 0, 1, v, 0); }
      for (let i = 0; i < SEG; i++) { const a = b0 + i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aJ', new THREE.Float32BufferAttribute(A, 3));
  g.setIndex(I);
  return g;
}

export function createJelly({ Q, G }, group) {
  const tier = Q.tier | 0, NJ = [40, 24, 16][min(max(tier, 0), 2)];
  let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const jg = jellyGeometry();
  const iJ = new Float32Array(NJ * 4); for (let i = 0; i < NJ; i++) { iJ[i * 4] = rnd(); iJ[i * 4 + 1] = rnd(); iJ[i * 4 + 2] = rnd(); iJ[i * 4 + 3] = rnd(); }
  jg.setAttribute('iJ', new THREE.InstancedBufferAttribute(iJ, 4));
  jg.instanceCount = NJ; jg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uJY = { value: new THREE.Vector2(-18, -3) };
  const mesh = new THREE.Mesh(jg, worldMaterial({ vert: V_JF, frag: F_JF, uniforms: { uJB: { value: new THREE.Vector2(90, 1.4) }, uJY }, side: THREE.DoubleSide,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false; mesh.renderOrder = 14; group.add(mesh);
  function update(camera) {
    // they drift from a little over the sea floor to under the surface, within about 12 m of the camera's depth
    const cy = camera.position.y; let fl = terrain(camera.position.x, camera.position.z) + 3;
    if (fl > -5) fl = -18;
    const lo = max(fl, cy - 12), hi = max(lo + 4, min(-2.5, cy + 12));
    uJY.value.set(lo, hi);
    jg.instanceCount = max(3, Math.round(NJ * min(1, 0.4 + 0.6 * G.uDet.value)));
  }
  return { mesh, update, stats: () => ({ jellies: jg.instanceCount, tris: jg.instanceCount * jg.index.count / 3 }) };
}
