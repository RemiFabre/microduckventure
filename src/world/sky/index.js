import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { rr, rseed, vnoise, TAU, cos, sin, sqrt, pow, min, max } from '../../core/math.js';
import { biome } from '../land/biome.js';
import { terrain, O as TO } from '../terrain.js';

const OUT = /* glsl */`layout(location = 0) out highp vec4 fragColor;`;

const V_CLOUD = /* glsl */`
${GLSL_COMMON}
in vec4 iA;      // cloud: x, z inside the wrapping square, base height, seed
in vec4 iB;      // puff: offset from the cloud's centre (xyz), radius
in vec4 iC;      // puff: offset / cloud size (xyz, the lump's normal), whiteness
uniform float uB; uniform float uFarC; uniform vec2 uNear;   // uNear: largest radius / distance, alpha floor inside a puff
out vec2 vUv; out vec3 vWp; out vec3 vLump; out vec3 vR; out vec3 vU; flat out vec3 vS;
void main() {
  vec2 base = iA.xy + vec2(uTime * 5., uTime * 1.5);                 // the wind
  vec2 c = base + uB * floor((uCam.xz - base) / uB + .5);
  vec3 ctr = vec3(c.x, iA.z, c.y) + iB.xyz;
  float d = distance(ctr, uCam), R = iB.w;
  float far = uFarC * (.65 + .35 * uDet);
  // far: melt into the haze. near: thin out as the camera flies into the puff (never a hard pop)
  float fade = ss(far, far * .72, d) * (uNear.y + (1. - uNear.y) * ss(R * .2, R * 1.1 + 30., d)) * ss(2., R * .25 + 6., d);
  // bound the fill cost by construction: a puff never looks bigger than uNear.x radians of half-angle,
  // so inside a cloud each one covers a bounded part of the screen (it shrinks into mist as it passes)
  R = min(R, d * uNear.x);
  if (fade <= .003) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 wp = ctr + (vR * position.x + vU * position.y * .82) * R;
  gl_Position = projectionMatrix * viewMatrix * vec4(bend(wp), 1.);
  vUv = position.xy; vWp = wp; vLump = iC.xyz; vS = vec3(iA.w, fade, iC.w);
}`;
const F_CLOUD = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; in vec3 vWp; in vec3 vLump; in vec3 vR; in vec3 vU; flat in vec3 vS;
void main() {
  float r = length(vUv);
  if (r > 1.) discard;
  // a soft ball with a torn edge
  vec2 q = vUv * .37 + vS.x * vec2(13.7, 7.3);
  float n = texture(uDetailTex, q).a, n2 = texture(uDetailTex, q * 2.9 + .41).a;
  float body = ss(1., .28, r + (n - .5) * .75 + (n2 - .5) * .28);
  float a = body * vS.y * .9 * (1. - .6 * uNk.z);   // (thinner at night: the stars show between them)
  if (a < .004) discard;
  // the puff's own roundness plus where it sits in the cloud
  vec3 V = normalize(uCam - vWp);
  vec3 nb = normalize(vR * vUv.x + vU * vUv.y + V * sqrt(max(1. - r * r, 0.)) * .9);
  vec3 N = normalize(nb * .55 + vLump * 1.25 + vec3(0., .15, 0.));
  float sun = sat(dot(N, uSun) * .62 + .46);
  sun = sun * sun * (.85 + .3 * n);
  float belly = ss(-.75, .35, vLump.y);                              // flat grey base, bright crown
  vec3 shade = mix(vec3(.36, .44, .62), vec3(.62, .72, .90), belly) * 1.25 * uAmbK;
  vec3 lit = vec3(1., .965, .90) * 3.1 * (LK * .8 + uAmbK * .2) + vec3(1.3, .55, .5) * uNk.y * 1.1;   // (gold, then rosy at dusk)
  vec3 c = mix(shade, lit, sun * (.35 + .65 * belly)) * mix(.86, 1., vS.z);
  // light coming through the thin edge when the sun is behind the cloud
  float mu = max(dot(-V, uSun), 0.);
  c += (vec3(1., .86, .62) * pow(mu, 9.) * (1. - body) * 3.5 + vec3(1., .9, .75) * pow(mu, 3.) * .25) * LK;
  c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(.2, .22, .26), uGloom); // FROM LAB: storm-dark clouds
  c = applyMedium(c, vWp);
  // at dusk and at night (src/game/daynight.js) they are lit like the sky: a body close to the sky's own tone behind
  // them, never darker, sunset colours on their tops on the sun's side, soft blue-silver edges by the moon's light
  float k = 1. - uNk.x;
  if (k > .001) {
    vec3 rd = -V, sk = skyAir(rd);
    float tops = belly * sat(dot(N, uSunT) * .7 + .45), rim = pow(1. - sat(dot(nb, V)), 2.) * (.55 + .45 * sat(dot(N, uSun)));
    vec3 cn = sk * (1.04 + .3 * belly) + vec3(1.7, .66, .36) * tops * uNk.y * .9
            + vec3(.55, .66, .88) * (rim * .35 + pow(max(dot(rd, uSun), 0.), 10.) * .5) * uNk.z * (1. - uGloom);
    c = mix(c, max(c, cn), k);
  }
  fragColor = vec4(min(c, vec3(40.)) * a, a);
}`;

const V_WISP = /* glsl */`
${GLSL_COMMON}
in vec4 iS;      // where in the box (0..1)^3, random
uniform float uBox;
out vec2 vUv; out float vA;
void main() {
  float sp = length(uDuckVel);
  float show = ss(52., 150., sp) * (1. - uSpace);
  if (show <= .003 || uCam.y <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float box = uBox * (1. + sp * .004);
  vec3 dir = uDuckVel / max(sp, 1.);
  vec3 p = uCam + (fract(iS.xyz - uCam / box) - .5) * box;
  vec3 rel = p - uCam; float d = length(rel);
  float len = sp * (.035 + .05 * iS.w);
  vec3 side = normalize(cross(dir, rel));
  float wd = (.006 * d + .03) * (.6 + .8 * iS.w);
  vec3 wp = p + dir * position.y * len + side * position.x * wd;
  vA = show * ss(box * .5, box * .34, d) * ss(5., 18., d) * step(1., p.y) * (.5 + .5 * iS.w);
  vUv = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`;
const F_WISP = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; in float vA;
void main() {
  vec2 w = clamp(vUv, -1., 1.); float a = max((1. - w.x * w.x) * (1. - w.y * w.y) * vA * .30, 0.);
  fragColor = vec4(vec3(2.4, 2.5, 2.6) * SKL * a, a);
}`;

// weather near the camera: snow falling over the snow country (and high in the mountains), sand blowing low over
// the desert. One box of specks that wraps around the camera; each speck is stretched along its own motion as the
// camera sees it, so flying fast through snow draws streaks.
const V_WX = /* glsl */`
${GLSL_COMMON}
in vec4 iS;
uniform vec3 uWx;      // snow 0..1, sand 0..1, box side (m)
out vec2 vUv; out float vA; flat out float vSand;
void main() {
  float sand = step(uWx.x, uWx.y), amt = max(uWx.x, uWx.y), box = uWx.z;
  if (iS.w > amt || uCam.y <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float sd = fract(iS.w * 37.7);
  vec3 vel = sand > .5 ? vec3(19. + 9. * sd, -.4, 6.) : vec3(2.2 + sin(uTime * .7 + sd * 40.) * 1.2, -4.2 - 2.6 * sd, .9 + cos(uTime * .6 + sd * 30.) * 1.2);
  vec3 q = iS.xyz * box + vel * uTime;
  if (sand > .5) q.y = iS.y * iS.y * box * .5 + sin(uTime * 2. + sd * 50.) * .4;      // sand stays low: thick near the bottom of the box
  vec3 rel = (fract((q - uCam) / box) - .5) * box;
  if (sand > .5) rel.y = q.y - box * .12;
  vec3 p = uCam + rel; float d = length(rel);
  vec3 rv = vel - uDuckVel; float sp = length(rv);
  float size = (sand > .5 ? .03 : .03 + .035 * sd) + d * .0016;
  float len = max(size, sp * (sand > .5 ? .012 : .012));
  vec3 dir = rv / max(sp, .01), side = normalize(cross(dir, rel) + vec3(1e-5));
  vec3 wp = p + dir * position.y * len + side * position.x * size;
  vA = ss(box * .5, box * .36, d) * ss(2.5, 8., d) * step(.3, p.y) * (sand > .5 ? .34 : .8) * min(1., size / len * 3. + .25);
  vUv = position.xy; vSand = sand;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`;
const F_WX = /* glsl */`
${GLSL_COMMON}${OUT}
in vec2 vUv; in float vA; flat in float vSand;
void main() {
  float a = ss(1., .2, length(vUv)) * vA;
  if (a < .004) discard;
  vec3 c = vSand > .5 ? vec3(1.7, 1.25, .72) : vec3(2.5, 2.6, 2.8);
  fragColor = vec4(c * sunE(1.).g * .5 * a, a);
}`;

export function createSky({ Q, scene }) {
  const group = new THREE.Group(); scene.add(group);
  const tier = Q ? Q.tier : 0;
  // B divides the world's period (65,536 m), so the clouds are the same after a trip round the world
  const NCLOUD = [270, 180, 40][tier], NPUFF = [10, 6, 5][tier], B = [16384, 16384, 8192][tier];
  const NWISP = [420, 260, 140][tier], NWX = [1500, 800, 400][tier];
  const quad = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), qi = new Uint16Array([0, 1, 2, 0, 2, 3]);

  // ---- clouds
  rseed(41);
  const n = NCLOUD * NPUFF, iA = new Float32Array(n * 4), iB = new Float32Array(n * 4), iC = new Float32Array(n * 4);
  let k = 0, made = 0, tries = 0;
  while (made < NCLOUD && tries++ < NCLOUD * 30) {
    const x = rr(0, B), z = rr(0, B);
    // cloud fields with open lanes between them
    if (vnoise(x / 2600, z / 2600, 3.7) < 0.42 && tries < NCLOUD * 20) continue;
    const high = rr(0, 1) < 0.24, low = !high && rr(0, 1) < 0.2;
    const base = high ? rr(1500, 2350) : low ? rr(300, 480) : rr(560, 1150);
    const W = high ? rr(260, 620) : low ? rr(90, 200) : rr(170, 480);          // half width
    const Hc = W * (high ? 0.22 : rr(0.42, 0.72));                              // height of the heap
    const seed = rr(0, 1), ang = rr(0, TAU), stretch = rr(1, 1.9);
    for (let p = 0; p < NPUFF; p++) {
      const t = p / (NPUFF - 1 || 1);
      // big puffs low and wide, smaller ones heaped on top
      const rad = W * (p < 3 ? rr(0.5, 0.72) : rr(0.26, 0.5)) * (1 - 0.3 * t);
      const rho = W * sqrt(rr(0, 1)) * (p < 3 ? 0.75 : 0.55 * (1 - 0.5 * t)), th = rr(0, TAU);
      let ox = cos(th) * rho * stretch, oz = sin(th) * rho;
      const cx = ox * cos(ang) - oz * sin(ang), cz = ox * sin(ang) + oz * cos(ang);
      const oy = p < 3 ? rad * rr(0.3, 0.5) : Hc * pow(rr(0.25, 1), 0.8) * (0.5 + 0.5 * t) + rad * 0.3;
      iA[k * 4] = x; iA[k * 4 + 1] = z; iA[k * 4 + 2] = base; iA[k * 4 + 3] = seed + p * 0.137;
      iB[k * 4] = cx; iB[k * 4 + 1] = oy; iB[k * 4 + 2] = cz; iB[k * 4 + 3] = rad;
      iC[k * 4] = cx / (W * 1.4); iC[k * 4 + 1] = (oy - Hc * 0.42) / (Hc * 0.7 + 1); iC[k * 4 + 2] = cz / (W * 1.4); iC[k * 4 + 3] = rr(0, 1);
      k++;
    }
    made++;
  }
  const cg = new THREE.InstancedBufferGeometry();
  cg.setAttribute('position', new THREE.BufferAttribute(quad, 3)); cg.setIndex(new THREE.BufferAttribute(qi, 1));
  cg.setAttribute('iA', new THREE.InstancedBufferAttribute(iA, 4));
  cg.setAttribute('iB', new THREE.InstancedBufferAttribute(iB, 4));
  cg.setAttribute('iC', new THREE.InstancedBufferAttribute(iC, 4));
  cg.instanceCount = k; cg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const cloudMat = worldMaterial({
    vert: V_CLOUD, frag: F_CLOUD, uniforms: { uB: { value: B }, uFarC: { value: B * 0.48 }, uNear: { value: new THREE.Vector2([0.9, 0.45, 0.4][tier], [0.25, 0, 0][tier]) } },
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const clouds = new THREE.Mesh(cg, cloudMat); clouds.frustumCulled = false; clouds.renderOrder = 20; group.add(clouds);

  // ---- the air at speed
  const iS = new Float32Array(NWISP * 4); for (let i = 0; i < NWISP * 4; i++) iS[i] = rr(0, 1);
  const wg = new THREE.InstancedBufferGeometry();
  wg.setAttribute('position', new THREE.BufferAttribute(quad, 3)); wg.setIndex(new THREE.BufferAttribute(qi, 1));
  wg.setAttribute('iS', new THREE.InstancedBufferAttribute(iS, 4));
  wg.instanceCount = NWISP; wg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const wispMat = worldMaterial({
    vert: V_WISP, frag: F_WISP, uniforms: { uBox: { value: 150 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const wisps = new THREE.Mesh(wg, wispMat); wisps.frustumCulled = false; wisps.renderOrder = 21; group.add(wisps);

  // ---- snow and sand
  const iW = new Float32Array(NWX * 4); for (let i = 0; i < NWX * 4; i++) iW[i] = rr(0, 1);
  const xg = new THREE.InstancedBufferGeometry();
  xg.setAttribute('position', new THREE.BufferAttribute(quad, 3)); xg.setIndex(new THREE.BufferAttribute(qi, 1));
  xg.setAttribute('iS', new THREE.InstancedBufferAttribute(iW, 4));
  xg.instanceCount = NWX; xg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uWx = { value: new THREE.Vector3(0, 0, 64) };
  const wxMat = worldMaterial({
    vert: V_WX, frag: F_WX, uniforms: { uWx },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const wx = new THREE.Mesh(xg, wxMat); wx.frustumCulled = false; wx.renderOrder = 22; wx.visible = false; group.add(wx);
  let wxOn = 0;

  function update(dt, camera, P, env) {
    {
      // snow below 1.4 km over the snow country, and above the snow line in the mountains; sand below 250 m over the desert
      const b = biome(camera.position.x, camera.position.z), a = env.alt, lo = (t0, t1) => max(0, min(1, (t1 - a) / (t1 - t0)));
      const snow = max(b[2], b[1] * max(0, min(1, (a - 150) / 80))) * lo(900, 1400), gh = terrain(camera.position.x, camera.position.z);
      // sand blows only over the land, within about 70 m of the ground
      const sand = b[3] * TO[4] * max(0, min(1, (gh + 90 - a) / 40)) * 0.85;
      uWx.value.x = snow; uWx.value.y = sand; wxOn = max(snow, sand);
    }
    group.visible = !env.under && env.space < 0.999;
    if (!group.visible) return;
    // the puffs are out of sight above about 14 km (they fade with distance); the streaks belong to fast flight
    clouds.visible = env.alt < B * 0.7;
    wisps.visible = P.speed > 50 && env.space < 0.98;
    wx.visible = wxOn > 0.02;
  }
  return { group, update, stats: () => ({ clouds: made, puffs: k, wisps: NWISP, tris: (k + NWISP + (wxOn > 0.02 ? NWX : 0)) * 2, calls: 2 + (wxOn > 0.02 ? 1 : 0), snow: uWx.value.x, sand: uWx.value.y }) };
}
