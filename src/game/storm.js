import * as THREE from 'three';
import { G } from '../core/shaderlib.js';
import { WORLD } from '../world/terrain.js';
import { sin, cos, max, min, hypot } from '../core/math.js';

const NP = 44, NSEG = 14;
const V_PUFF = /* glsl */`
in vec4 iP; uniform vec3 uC; uniform vec3 uSun; out vec2 vUv; out vec3 vOff; out float vD; out vec3 vSun;
void main() { vec4 mv = viewMatrix * vec4(uC + iP.xyz, 1.); vD = -mv.z; mv.xy += position.xy * iP.w; gl_Position = projectionMatrix * mv; vUv = position.xy; vOff = iP.xyz;
  vSun = normalize((viewMatrix * vec4(uSun, 0.)).xyz); }`;
const F_PUFF = /* glsl */`
precision highp float; in vec2 vUv; in vec3 vOff; in float vD; in vec3 vSun; uniform float uFlash; uniform vec3 uFp; uniform float uOn; uniform float uTime; uniform float uGloom; uniform vec3 uAmbK, uLc;
layout(location = 0) out highp vec4 fragColor;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 q = clamp(vUv, -1., 1.); float lr = length(q), r = min(lr, 1.);
  if (lr > 1.) discard;   // (the quad's corners: nothing there; skipped before the noise)
  // billows: the edge of each puff is broken by a slow noise, so the cloud has an outline of heaps, not one smooth oval
  vec2 sd = vOff.xz * .013; float b = vn(q * 2.6 + sd + uTime * .02) * .65 + vn(q * 5.7 - sd) * .35;
  float a = smoothstep(1., .25, r + (b - .5) * .45) * smoothstep(1., .85, lr);   // (and none at the circle's edge, whatever the noise)
  float top = clamp(vOff.y / 70. * .5 + .5 + q.y * .3, 0., 1.);
  // each puff a ball lit on its sun side, a paler edge where it thins, a dark belly: from the side the cloud has
  // volume (seen from 400 m, with the storm's darker exposure, it read as one flat black blot)
  vec3 n = normalize(vec3(q * .9, sqrt(max(1. - r * r, 0.)) + .15));
  float sun = clamp(dot(n, vSun) * .6 + .45, 0., 1.);
  // From afar, in fair weather, it is THE dark cloud of the sky. Near it the storm darkens the whole picture (its
  // exposure falls by more than half), and the same dark puffs turned into ink: there (uGloom, the storm's grey) they
  // are lit closer to the scene's own scale (the fair-weather clouds are lit at about 3), a storm but not a blot.
  float near = clamp(uGloom, 0., 1.); near *= near;
  vec3 col = mix(mix(vec3(.06, .07, .1), vec3(.36, .39, .48), top * top), mix(vec3(.3, .32, .4), vec3(1.7, 1.78, 2.), top * top), near)
           * (.5 + .8 * sun) * (.8 + .4 * b);
  col += mix(vec3(.08, .09, .11), vec3(.75, .78, .88), near) * smoothstep(.35, .9, r) * (.3 + .7 * top);
  col *= uAmbK * .6 + uLc * vec3(.235, .25, .276);   // (the light of the hour: shaderlib.js SKL)
  col += vec3(1., .9, .5) * uFlash * 2.4 * exp(-length(vOff - uFp) / 80.);
  // close to the lens a puff thins out, so that flying through it is flying in a dark mist
  fragColor = vec4(col, a * .86 * uOn * smoothstep(4., 60., vD) * (1. - smoothstep(6000., 8000., vD)));
}`;
const V_BOLT = /* glsl */`void main() { gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
const F_BOLT = /* glsl */`
precision highp float; uniform float uBolt;
layout(location = 0) out highp vec4 fragColor;
void main() { fragColor = vec4(vec3(3.2, 2.8, 1.3) * uBolt, 0.); }`;

export function createStorm({ scene, x, z, y = 420, on = {} }) {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const group = new THREE.Group(); scene.add(group);
  const quad = new THREE.PlaneGeometry(2, 2), g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
  const iP = new Float32Array(NP * 4);
  for (let i = 0; i < NP; i++) { // an anvil: wide and flat at the base, heaped up in the middle
    const a = rnd() * 6.2832, r = Math.sqrt(rnd()) * 210, up = rnd();
    iP[i * 4] = cos(a) * r; iP[i * 4 + 2] = sin(a) * r * 0.75; iP[i * 4 + 1] = -40 + up * up * 200 * (1 - r / 270); iP[i * 4 + 3] = 75 + rnd() * 60;
  }
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(iP, 4)); g.instanceCount = NP;
  const u = { uC: { value: new THREE.Vector3(x, y, z) }, uFlash: { value: 0 }, uFp: { value: new THREE.Vector3() }, uOn: { value: 1 }, uBolt: { value: 0 }, uSun: G.uSun, uTime: G.uTime, uGloom: G.uGloom, uAmbK: G.uAmbK, uLc: G.uLc };
  const puffs = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_PUFF, fragmentShader: F_PUFF, uniforms: u, transparent: true, depthWrite: false }));
  puffs.frustumCulled = false; puffs.renderOrder = 21; group.add(puffs);
  const bp = new Float32Array((NSEG + 1) * 6), bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  { const ix = []; for (let i = 0; i < NSEG; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } bg.setIndex(ix); }
  const bolt = new THREE.Mesh(bg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: V_BOLT, fragmentShader: F_BOLT, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }));
  bolt.frustumCulled = false; bolt.renderOrder = 32; bolt.visible = false; group.add(bolt);
  const home = new THREE.Vector3(x, y, z), c = u.uC.value;
  let wait = 1.5, again = 0, strikes = 0;
  function strike(camera) {
    const fx = (Math.random() - 0.5) * 220, fz = (Math.random() - 0.5) * 150; u.uFp.value.set(fx, 0, fz); u.uFlash.value = 1; u.uBolt.value = 1; strikes++;
    // a jagged ribbon from the cloud's belly down to the sea, turned to face the camera, wide enough to show from far
    const d = hypot(camera.position.x - c.x, camera.position.z - c.z), w = max(1.2, d / 260), rx = -(camera.position.z - c.z) / (d || 1), rz = (camera.position.x - c.x) / (d || 1);
    let px = c.x + fx, pz = c.z + fz;
    for (let i = 0; i <= NSEG; i++) {
      const k = i / NSEG, py = (c.y - 30) * (1 - k), ww = w * (1 - 0.5 * k), o = i * 6;
      bp[o] = px - rx * ww; bp[o + 1] = py; bp[o + 2] = pz - rz * ww; bp[o + 3] = px + rx * ww; bp[o + 4] = py; bp[o + 5] = pz + rz * ww;
      px += (Math.random() - 0.5) * 34; pz += (Math.random() - 0.5) * 34;
    }
    bg.attributes.position.needsUpdate = true; bolt.visible = true;
  }
  function update(dt, camera, P, away) {
    group.visible = !away; if (away) return;
    c.copy(home); c.x += WORLD * Math.round((P.pos.x - c.x) / WORLD); c.z += WORLD * Math.round((P.pos.z - c.z) / WORLD);
    const d = c.distanceTo(P.pos);
    u.uFlash.value = max(0, u.uFlash.value - dt * 4.5); u.uBolt.value = max(0, u.uBolt.value - dt * 6); if (u.uBolt.value <= 0) bolt.visible = false;
    puffs.visible = d < 9000; if (d > 9000) return;
    wait -= dt; if (again > 0) { again -= dt; if (again <= 0) { u.uFlash.value = 0.8; u.uBolt.value = 0.7; bolt.visible = true; } }
    if (wait <= 0) { wait = 1.4 + Math.random() * 3; again = 0.11; strike(camera); if (d < 230) on.inside?.(); }
  }
  return { group, update, pos: c, home, get strikes() { return strikes; } };
}
