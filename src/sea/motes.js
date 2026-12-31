// ============================================================================
// What glints in the water: tiny gold and green specks that twinkle along the kelp stems and, more sparsely, in the
// open water, brightest where the sun reaches (the drifting marine snow is sea.js's; the bubbles are sealife.js's).
// The glints are after Abyssal Garden (source/src/shaders.js vsGl / fsGl, sway and palette; source/src/world.js glint
// placement along each kelp column), Copyright (c) 2026 Maksymilian Dendura, MIT licence. Changed for this game:
// nothing is baked. Each frame the nearest kelp columns sea.js draws are copied into a tiny float texture; every
// column carries a fixed set of glints hashed from its position (so a column keeps its own glints whatever its place in
// the list), more on taller columns. A few more drift in a box that wraps around the camera. Lit by the sun's depth
// and by the caustic beams they sit in. One draw call, additive, no depth writes. Only under water.
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../core/shaderlib.js';
import { min, max } from '../core/math.js';
import { createJelly } from './jelly.js';

const V_GLINT = /* glsl */`
${GLSL_COMMON}
uniform vec3 uCR, uCU;
uniform sampler2D uCols; // kelp columns: x, ground y, z, height (0 = none)
uniform vec4 uGl;        // free glints, glints per column, box side (m), gain
uniform float uReach;    // how far the kelp glints show (m)
uniform vec2 uNr;        // near glints (the first ones): count, box side (m)
out vec2 vUv; flat out vec3 vCol;
float hu(uint x) { x ^= x >> 16; x *= 0x7feb352du; x ^= x >> 15; x *= 0x846ca68bu; x ^= x >> 16; return float(x) * (1. / 4294967296.); }
vec2 sway(vec2 p, float h, float t) {
  float ph = dot(p, vec2(.031, .017));
  float a = .024 * pow(max(h, 0.), 1.25);
  return a * (vec2(sin(t * .5 + ph + h * .09), cos(t * .37 + ph * 1.3 + h * .07)) + .35 * vec2(sin(t * 1.3 + ph * 3. + h * .3), cos(t * 1.1 + ph * 2. + h * .23)));
}
vec3 pal(float h) { return h < .3 ? vec3(1., .62, .08) : h < .6 ? vec3(.12, 1., .22) : h < .8 ? vec3(.2, .85, 1.) : vec3(1., .3, .8); }
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2. - 1.; float t = uTime;
  int id = gl_InstanceID, NF = int(uGl.x);
  vec3 p; float sz, s, ph, fade;
  if (id < NF) {
    // a free glint: drifting slowly with the current, in a box around the camera (a small dense one close by, where
    // they read big, and a wide sparse one)
    bool nr = id < int(uNr.x);
    uint u = nr ? uint(id) * 4u + 900007u : uint(id - int(uNr.x)) * 4u + 7u; float B = nr ? uNr.y : uGl.z;
    vec3 r = vec3(hu(u), hu(u + 1u), hu(u + 2u)); s = hu(u + 3u);
    p = r * B + vec3(t * .05, t * .012, t * .035) + .3 * vec3(sin(t * .31 + s * 70.), sin(t * .23 + r.x * 50.), cos(t * .27 + r.z * 60.));
    p = uCam + (fract((p - uCam) / B + .5) - .5) * B;
    sz = nr ? .018 + .03 * hu(u + 9u) : .012 + .025 * hu(u + 9u); ph = hu(u + 5u) * .6; fade = ss(B * .5, B * .36, distance(p, uCam)) * (nr ? ss(1.2, 3., distance(p, uCam)) : 1.);
  } else {
    // a glint on a kelp column: its height, angle and distance from the stem come from the column's place
    int k = id - NF, PER = int(uGl.y), c = k / PER; k -= c * PER;
    vec4 cd = texelFetch(uCols, ivec2(c, 0), 0);
    uvec2 ci = uvec2(ivec2(floor(cd.xz * 2.)));
    uint u = (ci.x * 7919u + ci.y * 104729u) * 2654435761u + uint(k) * 40503u;
    if (cd.w <= 0. || float(k) >= float(PER) * cd.w / 40.) { gl_Position = vec4(2., 2., 2., 1.); return; }
    float h = hu(u) * cd.w, a = hu(u + 1u) * TAU, rr = mix(.15, .8, hu(u + 2u)) * (1. - .5 * h / cd.w);
    s = hu(u + 3u);
    p = cd.xyz + vec3(cos(a) * rr, h, sin(a) * rr);
    p.xz += sway(cd.xz, h, t);
    p += .1 * vec3(sin(t * .7 + s * 50.), sin(t * .9 + s * 70.), cos(t * .8 + s * 90.));
    sz = mix(.018, .05, hu(u + 4u)); ph = hu(u + 5u) * (hu(u + 6u) < .2 ? 1. : .6); fade = ss(uReach, uReach * .7, distance(p, uCam));
  }
  float d = distance(p, uCam);
  if (p.y > -.4 || d < .3 || fade <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  // never smaller than a few pixels: a far speck grows and dims instead of flickering
  float px = d * 2. * length(uCU) * uRes.w, wd = min(max(sz, px * 2.5), px * 4.), e = min(sz / wd, 2.);
  vec3 w = p + (normalize(uCR) * q.x + normalize(uCU) * q.y) * wd;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); vUv = q;
  float tw = pow(.5 + .5 * sin(t * (.35 + .9 * hs(s * 3.1)) + s * 100.), 4.);
  float beam = textureLod(uWaterTex, cuv(p) / 4.1, 0.).r;
  float lit = .7 + 1.8 * sunE(p.y).g * (.45 + 1.1 * ss(.75, 1., beam));
  vCol = mix(pal(ph), vec3(.22, 1., .82) * (1.6 + 2. * tw), uNk.z * .85) * (.2 + tw * 1.7) * lit * pow(e, 1.5) * exp(-SIG.g * d) * ss(.4, 1.5, d) * fade * ss(-.4, -2., p.y) * uGl.w;
}`;
const F_GLINT = /* glsl */`
precision highp float;
layout(location = 0) out highp vec4 fragColor;
in vec2 vUv; flat in vec3 vCol;
void main() { float r = dot(vUv, vUv); fragColor = vec4(min(vCol * exp(-r * 7.) * (1. - smoothstep(.7, 1., r)), vec3(10.)), 0.); }`;

export function createMotes({ Q, scene, camU, G, sea }) {
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const tier = Q.tier | 0;
  const NF = tier > 1 ? 160 : tier ? 450 : 800;       // free glints in the open water
  const NN = tier > 1 ? 110 : tier ? 380 : 700, NBOX = 26; // and a denser shell of them close to the camera
  const M = tier > 1 ? 28 : tier ? 56 : 96;           // kelp columns that carry glints (the nearest ones)
  const PER = tier > 1 ? 28 : tier ? 80 : 150;        // glints on a 40 m column (fewer on shorter ones)
  const REACH = tier > 1 ? 34 : tier ? 50 : 64, BOX = 40;
  const cols = new Float32Array(M * 4);
  const tex = new THREE.DataTexture(cols, M, 1, THREE.RGBAFormat, THREE.FloatType); tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); geo.setIndex([0, 1, 2, 1, 3, 2]);
  geo.instanceCount = NF; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uGl = { value: new THREE.Vector4(NN + NF, PER, BOX, 40) }, uReach = { value: REACH }, uNr = { value: new THREE.Vector2(NN, NBOX) };
  const mesh = new THREE.Mesh(geo, worldMaterial({ vert: V_GLINT, frag: F_GLINT, uniforms: { ...camU, uGl, uReach, uNr, uCols: { value: tex } }, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation }));
  mesh.frustumCulled = false; mesh.renderOrder = 21; group.add(mesh);

  const jelly = createJelly({ Q, G }, group);

  // the kelp columns sea.js has just put in its draw lists (those in view), nearest first
  let kelpAttrs = null, nCols = 0;
  const best = new Float32Array(M * 5); // (distance squared, x, y, z, height), nearest first: no allocation per frame
  function gatherColumns(cp, reach) {
    if (!kelpAttrs) { kelpAttrs = []; if (sea) sea.group.traverse((o) => { const g = o.geometry; if (g && g.attributes && g.attributes.iCol) kelpAttrs.push(g); }); }
    let nb = 0;
    for (const g of kelpAttrs) {
      const a = g.attributes.iCol.array, cnt = g.instanceCount;
      for (let i = 0; i < cnt; i++) {
        const o = i * 4, dx = a[o] - cp.x, dz = a[o + 2] - cp.z, d2 = dx * dx + dz * dz;
        if (d2 >= reach * reach || a[o + 3] <= 0 || (nb === M && d2 >= best[(M - 1) * 5])) continue;
        let j = nb < M ? nb++ : M - 1;
        for (; j > 0 && best[(j - 1) * 5] > d2; j--) for (let k = 0; k < 5; k++) best[j * 5 + k] = best[(j - 1) * 5 + k];
        best[j * 5] = d2; best[j * 5 + 1] = a[o]; best[j * 5 + 2] = a[o + 1]; best[j * 5 + 3] = a[o + 2]; best[j * 5 + 4] = a[o + 3];
      }
    }
    nCols = nb;
    for (let j = 0; j < nb; j++) for (let k = 0; k < 4; k++) cols[j * 4 + k] = best[j * 5 + 1 + k];
    tex.needsUpdate = true;
  }

  function update(dt, camera, P, env) {
    group.visible = !!(env && env.under) && camera.position.y < -0.3;
    if (!group.visible) return;
    // the Auto quality's draw distance shrinks the reach and the free box (the free count goes with the box's volume)
    const det = min(max(G.uDet.value, 0.5), 1), nn = Math.round(NN * det), nf = nn + Math.round(NF * det * det * det);
    uNr.value.x = nn; uGl.value.x = nf; uGl.value.z = BOX * det; uReach.value = REACH * det;
    gatherColumns(camera.position, uReach.value + 2);
    geo.instanceCount = nf + nCols * PER;
    jelly.update(camera);
  }
  return { group, update, uGl, stats: () => ({ glints: group.visible ? geo.instanceCount : 0, cols: nCols, ...jelly.stats(), calls: group.visible ? 2 : 0 }) };
}
