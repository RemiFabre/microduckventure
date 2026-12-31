// ============================================================================
// Two things to find under Lake Wampo's water: a toy sailboat as big as a church, sunk on its side where the big pond's
// long tail runs out (the giant's? the dog's?), its sail painted with a paw, its lantern still lit; and in the small
// pond a giant clam that breathes open and shut round a glowing pearl, and opens wide when the duck comes close.
// One mesh, one draw call; made in the lake's own axes (under.js's lie() puts them on the floor) when under.js first
// shows its small things. Per frame: how far the clam is open.
// ============================================================================
import * as THREE from 'three';
import { worldMaterial } from '../../core/shaderlib.js';
import { OUT } from './common.js';

const { sin, cos, PI, sqrt, max, pow, hypot } = Math;
export const BOAT = { X: 213, Z: -3521, yaw: 0.4, size: 110 };
export const CLAM = { X: 1913, Z: 3429, yaw: 2.2, size: 48 };

// G: under.js's GLSL pieces; lie: under.js's lie(); air: the koi's uniforms; catTop: the top of the sleeping catfish (lake axes)
export function createFinds(air, G, lie, catTop) {
  const P = [], N = [], C = [], K = [], I = [];
  // a surface F(u, w) -> [x, y, z] in the thing's own units, its colour col(u, w), its part; out(p): roughly outward
  const surf = (nu, nw, F, col, part) => {
    const b = P.length / 3, e = 1e-3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nw; j++) {
      const u = i / nu, w = j / nw, p = F(u, w), du = F(Math.min(u + e, 1), w).map((v, k) => v - F(Math.max(u - e, 0), w)[k]), dw = F(u, Math.min(w + e, 1)).map((v, k) => v - F(u, Math.max(w - e, 0))[k]);
      let n = [du[1] * dw[2] - du[2] * dw[1], du[2] * dw[0] - du[0] * dw[2], du[0] * dw[1] - du[1] * dw[0]]; const l = hypot(...n) || 1; n = n.map((v) => v / l);   // (the triangles turn the same way: the shader faces it to the eye)
      P.push(...p); N.push(...n); C.push(...col(u, w)); K.push(part);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nw; j++) { const a = b + i * (nw + 1) + j, c = a + nw + 1; I.push(a, c, a + 1, a + 1, c, c + 1); }
  };
  // ---- the boat, its length 1 along z (bow +z), its deck at y = 0; then laid on its side
  const W = (u) => 0.22 * pow(Math.max(1 - pow(Math.max(u, 0), 2.6), 0), 0.55) * (0.82 + 0.18 * sin(PI * Math.min(u + 0.5, 1))), D = (u) => 0.13 * (0.55 + 0.45 * sin(PI * (0.15 + 0.85 * u)));
  const hull = (u, w) => { const z = u - 0.5, a = PI * w; return [-W(u) * cos(a), -D(u) * sin(a) + 0.02 * u * u, z]; };
  surf(24, 12, (u, w) => hull(u, w), (u, w) => { const y = -sin(PI * w); return y > -0.25 ? [0.97, 0.96, 0.92] : y > -0.38 ? [0.30, 0.62, 0.98] : [1.0, 0.80, 0.20]; }, 0);
  surf(24, 1, (u, w) => [W(u) * (w * 2 - 1), 0.02 * u * u, u - 0.5], (u, w) => [0.78, 0.56, 0.34], 0);                  // the deck
  surf(1, 8, (u, w) => [W(0) * cos(PI * w) * u, -D(0) * sin(PI * w) * u, -0.5], () => [1.0, 0.80, 0.20], 0);                   // its stern
  const mast = (u, w) => [0.012 * cos(2 * PI * w), u * 0.78, 0.06 + 0.012 * sin(2 * PI * w)];
  surf(1, 8, mast, () => [0.72, 0.52, 0.32], 0);
  // the sail: a soft triangle from the mast to the boom, a paw painted on it
  surf(10, 10, (u, w) => { const y = 0.06 + 0.68 * u, z = 0.07 - 0.42 * w * (1 - u); return [0.05 * sin(PI * w) * (1 - u) + 0.015 * sin(u * 9.), y, z]; },
    (u, w) => { const y = 0.06 + 0.68 * u, z = 0.07 - 0.42 * w * (1 - u), pd = (x, yy, r) => hypot(z - x, y - yy) < r; const paw = pd(-0.10, 0.22, 0.055) || pd(-0.05, 0.31, 0.022) || pd(-0.10, 0.325, 0.022) || pd(-0.15, 0.31, 0.022) || pd(-0.165, 0.265, 0.02);
      return paw ? [1.0, 0.45, 0.60] : [0.98, 0.97, 0.93]; }, 1);
  surf(4, 6, (u, w) => { const a = PI * u, b = 2 * PI * w, r = 0.045; return [r * sin(a) * cos(b), 0.81 + r * cos(a), 0.06 + r * sin(a) * sin(b)]; }, () => [1, 0.85, 0.5], 4);   // its lantern, at the mast's top
  const nBoat = P.length / 3;
  // ---- the clam, a unit wide, its hinge along x at z = 0, it opens towards +z: the lower shell, the upper one, the pearl
  const shell = (s) => (u, w) => { const a = PI * (0.08 + 0.84 * w), r = 0.06 + 0.94 * u, rib = 0.018 * pow(r, 1.2) * cos(a * 16), edge = 0.035 * pow(r, 8) * cos(a * 8);
    return [r * cos(a) * 0.55, s * (0.26 * pow(sin(PI * Math.min(r * 0.92 + 0.08, 1)), 0.75) * (0.65 + 0.35 * sin(a)) + rib + edge * 0.5) + s * 0.012, r * sin(a) * 0.62]; };   // (a lens: deepest in the middle of the fan)
  const shellCol = (u, w) => { const t = 0.5 + 0.5 * cos(PI * (0.08 + 0.84 * w) * 16), e = u > 0.93 ? 0.65 : 1; return [(0.52 + 0.45 * t) * e, (0.28 + 0.34 * t) * e, (0.68 + 0.14 * t) * e]; };   // (ribs: deep violet and pink)
  surf(10, 32, shell(-1), shellCol, 2);
  surf(10, 32, shell(1), shellCol, 3);
  surf(8, 12, (u, w) => { const a = PI * u, b = 2 * PI * w, r = 0.085; return [r * sin(a) * cos(b), -0.03 + r * cos(a), 0.30 + r * sin(a) * sin(b)]; }, () => [1, 0.96, 0.98], 5);
  // into the lake's axes: the boat sits on its keel in the sand, listing a little, its mast reaching up towards the light; the clam flat
  const Bp = lie(BOAT), Cp = lie(CLAM), roll = 0.28, cr = cos(roll), sr = sin(roll), pos = new Float32Array(P.length), nrm = new Float32Array(N.length), t = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < P.length / 3; i++) {
    let [x, y, z] = P.slice(i * 3, i * 3 + 3), [a, b, c] = N.slice(i * 3, i * 3 + 3);
    if (i < nBoat) { const yy = y + 0.11; [x, y] = [x * cr - yy * sr, x * sr + yy * cr - 0.03]; [a, b] = [a * cr - b * sr, a * sr + b * cr]; Bp.at(x, y, z, t); q.set(0, 0, 0).addScaledVector(Bp.x, a).addScaledVector(Bp.up, b).addScaledVector(Bp.z, c); }
    else { Cp.at(x, y + 0.24, z, t); q.set(0, 0, 0).addScaledVector(Cp.x, a).addScaledVector(Cp.up, b).addScaledVector(Cp.z, c); }
    pos.set([t.x, t.y, t.z], i * 3); q.normalize(); nrm.set([q.x, q.y, q.z], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('aCol', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(K, 1));
  g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  const hinge = Cp.at(0, 0.24, 0), uClam = { value: new THREE.Vector4(hinge.x, hinge.y, hinge.z, 0.2) }, uHx = { value: Cp.x.clone() };
  const { LK, PUT, LIGHT } = G;
  const VERT = /* glsl */`${LK}${PUT}
in vec3 aCol; in float aPart;
uniform vec4 uClam; uniform vec3 uHx;     // the clam's hinge (lake axes), how far it is open (radians); the hinge's axis
out vec3 vWp; out vec3 vN; out vec3 vC; out vec4 vP; out float vK;
vec3 turn(vec3 v, vec3 k, float a) { return v * cos(a) + cross(k, v) * sin(a) + k * dot(k, v) * (1. - cos(a)); }
void main() {
  vec3 L = position, n = normal;
  if (aPart > 2.5 && aPart < 3.5) { L = uClam.xyz + turn(L - uClam.xyz, uHx, -uClam.w); n = turn(n, uHx, -uClam.w); }
  vWp = put(L); vN = dirL(n); vC = aCol; vP = vec4(L, over(L)); vK = aPart;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
  const FRAG = /* glsl */`${LK}${OUT}${LIGHT}
uniform vec4 uClam;
in vec3 vWp; in vec3 vN; in vec3 vC; in vec4 vP; in float vK;
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN) * (gl_FrontFacing ? 1. : -1.), alb = vC, glow = vec3(0.);
  float up = dot(n, uY), k = vK, pulse = .75 + .25 * sin(uTime * .8);
  vec4 t = texture(uMap, vP.xz * .05 + vP.y * .03);
  if (k < 1.5) {                                   // the boat, a while under water: soft moss on what looks up, sand on its low side
    alb *= .85 + .3 * t.r; alb = mix(alb, vec3(.30, .55, .26) * (.8 + .4 * t.g), ss(.7, .95, up * .6 + t.b * .5) * .5); glow = alb * .38;
  } else if (k < 3.5) {                            // the clam: ribbed lilac outside; inside, mother of pearl, lit by its pearl
    float inner = (k < 2.5) == gl_FrontFacing ? 0. : 1.; glow = alb * .2;   // (both shells' triangles face down: the lower one's outside, the upper one's inside)
    vec3 nacre = .75 + .25 * cos(6.283 * (dot(n, rd) * 1.5 + vec3(0., .33, .67)));
    alb = mix(alb * (.85 + .3 * t.r), vec3(.92, .9, .95) * nacre, inner);
    glow += vec3(1., .86, .92) * inner * (.5 + 1.2 * uClam.w) * pulse * .45;
  } else glow = k < 4.5 ? vec3(1., .78, .42) * 3. : vec3(1., .92, .96) * (2.4 + 1.4 * pulse);   // the lantern; the pearl
  vec3 sun = sunIn(vP.xyz, vP.w, max(d, 40.), up), fill = fillIn(up, vP.w);
  vec3 c = alb * (sun * (.4 + .9 * sat(dot(n, uSun))) + fill * (.75 + .25 * up)) + glow;
  c += sun * .25 * pow(max(dot(reflect(rd, n), uSun), 0.), 20.) * step(3.5, k);
  fragColor = fin(lakeMedium(c, vWp, vP.w, uY));
}`;
  const mesh = new THREE.Mesh(g, worldMaterial({ vert: VERT, frag: FRAG, uniforms: { ...air, uClam, uHx }, side: THREE.DoubleSide }));
  mesh.frustumCulled = false; mesh.name = 'lake finds';

  const NB = 70, tops = [catTop, Bp.at(0, 0.35, 0), Cp.at(0, 0.5, 0.3)], reach = [190, 130, 80];
  const bg = new THREE.InstancedBufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); bg.setIndex([0, 1, 2, 0, 2, 3]);
  { let sd = 7; const a = new Float32Array((NB + 1) * 3 * 4); for (let i = 0; i < a.length; i++) { sd = (sd * 16807) % 2147483647; a[i] = sd / 2147483647; } bg.setAttribute('aSeed', new THREE.InstancedBufferAttribute(a, 4)); }
  bg.instanceCount = NB * 3 + 3; bg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12);
  const uBt = { value: tops.map((t) => t.clone()) }, uBa = { value: new THREE.Vector3(1, 1, 1) };
  // (instances: NB bubbles for each of the three, then a soft pillar of light over each, standing on the water)
  const BVERT = /* glsl */`${LK}${PUT}
in vec4 aSeed;
uniform vec3 uBt[3]; uniform vec3 uBa;
out vec2 vUv; out vec3 vWp; out float vH; out float vA; out float vB;
void main() {
  int c = gl_InstanceID / ${NB}; vB = c > 2 ? 1. : 0.; if (c > 2) c = gl_InstanceID - ${NB * 3};
  vec3 b = uBt[c]; float al = c == 0 ? uBa.x : c == 1 ? uBa.y : uBa.z, lv = -dot(b.xz, b.xz) / (2. * uSea.z);
  vec3 cam, L; float d;
  if (vB > .5) {             // the pillar: 90 m of soft light up from the water, turned to the eye about its own axis
    L = vec3(b.x, lv, b.z); cam = put(L); d = length(cam);
    float w = max(7., d * .013), h = (position.y * .5 + .5) * 160.;
    vec3 rt = normalize(cross(uY, cam / max(d, 1e-3)));
    vWp = cam + uY * h + rt * position.x * w; vH = h + .5;
    vA = al * ss(14000., 5000., d) * ss(60., 220., d);
  } else {                   // a bubble, up from the find to the water and a little above it
    float H = lv - b.y + 70., t = fract(aSeed.x + uTime * (2.4 + 1.4 * aSeed.y) / H);   // (the last 70 m in the air)
    L = b + vec3(sin(uTime * .7 + aSeed.z * 20.) * (2. + 7. * t), t * H, cos(uTime * .6 + aSeed.w * 20.) * (2. + 7. * t));
    cam = put(L); d = length(cam); float sz = max(1. + 2. * aSeed.y, d * .008);
    vec3 fw = cam / max(d, 1e-3), rt = normalize(cross(uY, fw)), u2 = cross(fw, rt);
    vWp = cam + (rt * position.x + u2 * position.y) * sz; vH = over(L);
    vA = al * ss(0., .05, t) * ss(1., .85, t) * ss(9000., 2500., d);
  }
  vUv = position.xy;
  gl_Position = vA < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * vec4(mat3(viewMatrix) * vWp, 1.);
}`;
  const BFRAG = /* glsl */`${LK}${OUT}${LIGHT}
in vec2 vUv; in vec3 vWp; in float vH; in float vA; in float vB;
void main() {
  float r = length(vUv), a;
  if (vB > .5) { float v = vUv.y * .5 + .5; a = pow(1. - vUv.x * vUv.x, 1.5) * pow(1. - v, .9) * ss(0., .03, v) * 1.1 * (.85 + .15 * sin(uTime * 1.3 + v * 6.)); }
  else { if (r > 1.) discard; a = (.35 * ss(1., .2, r) + .9 * ss(.5, .88, r) * ss(1., .9, r)) * (.85 + .15 * sin(uTime * 3. + vWp.y)); }
  vec3 T = lakeMedium(vec3(1.), vWp, vH, uY) - lakeMedium(vec3(0.), vWp, vH, uY);
  fragColor = vec4((vH > 0. ? vec3(1., .78, .38) * 2.4 : vec3(.62, .95, 1.) * 2.) * a * vA * T, 1.);   // (in the water a cool glow; in the air warm gold, which shows on the pale lake and sky)
}`;
  const beacons = new THREE.Mesh(bg, worldMaterial({ vert: BVERT, frag: BFRAG, uniforms: { ...air, uBt, uBa }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  beacons.frustumCulled = false; beacons.name = 'lake beacons'; beacons.renderOrder = 2;
  let open = 0.2;
  // each frame, while shown: cam = the camera in the lake's axes; st: the game's word on the lake (st.seen: bits of the finds
  // reached, kept in the save by main.js). The clam breathes open and shut; near it, it opens wide
  function update(dt, time, cam, st) {
    const near = Math.max(0, 1 - hypot(cam.x - Cp.o.x, cam.y - Cp.o.y, cam.z - Cp.o.z) / 140);
    const want = 0.10 + 0.12 * (0.5 + 0.5 * sin(time * 0.35)) + 0.22 * near;
    open += (want - open) * Math.min(1, dt * 0.8); uClam.value.w = open;
    const A = uBa.value; let seen = st ? st.seen | 0 : 0;
    ['x', 'y', 'z'].forEach((k, i) => { const p = i ? (i === 1 ? Bp.o : Cp.o) : catTop; if (hypot(cam.x - p.x, cam.y - p.y, cam.z - p.z) < reach[i]) seen |= 1 << i;
      A[k] = Math.max(0, Math.min(1, A[k] + ((seen >> i) & 1 ? -dt / 4 : dt / 2))); });
    if (st) st.seen = seen;
  }
  return { mesh, beacons, update, boat: Bp, clam: Cp, keep: [[Bp.o, 80, 80], [Cp.o, 45, 45]] };
}
