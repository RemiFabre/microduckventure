// ============================================================================
// Fernwood's water, tar, soft shadows and beams of light: one material (one shader program) for all of them, always
// drawn as instanced meshes. aQ: across (-1..1, or 0..1 from a disc's middle), metres along, what it is (below), and
// how far down or up it (0..1).
//   0 river   1 still water   2 falling water   3 tar   4 shadow   5 beam of light   6 churned foam   7 ring on the ground
// ============================================================================
import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec4 aQ;
out vec3 vWp; out vec3 vN; out vec4 vQ; out vec2 vP;
void main() {
  mat4 mm = modelMatrix;
  #ifdef USE_INSTANCING
  mm = modelMatrix * instanceMatrix;
  #endif
  vec4 wp = mm * vec4(position, 1.);
  vWp = wp.xyz - uCam; vN = mat3(mm) * normal; vQ = aQ;
  vP = aQ.z < .5 ? vec2(aQ.x * 4.4, aQ.y) : aQ.yw * length(mm[0].xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec3 vWp; in vec3 vN; in vec4 vQ; in vec2 vP;
void main() {
  float d = length(vWp), k = vQ.z, day = nearShade(vWp), light = .25 + .75 * day; vec3 rd = vWp / max(d, 1e-3), c = vec3(0.); float a = 1.;
  if (k > 6.5) { a = ss(.62, .8, vQ.x) * ss(1., .86, vQ.x) * (.45 + .35 * sin(uTime * 2.2)); c = vec3(2.6, 1.9, .7); }
  else if (k > 5.5) {
    float n1 = texture(uMap, vP * .23 - vec2(uTime * .09, uTime * .05)).a, n2 = texture(uMap, vP * .11 + vec2(uTime * .07, -uTime * .1)).g;
    a = ss(1., .25, vQ.x + .5 * (n1 - .5)) * (.45 + .8 * n2); c = vec3(2.2, 2.35, 2.35) * light;
  } else if (k > 4.5) { a = .5 * (1. - vQ.w) * (1. - vQ.w) * (.75 + .25 * sin(uTime * 2.2 - vQ.w * 9.)); c = vec3(2.8, 2., .75); }
  else if (k > 3.5) { a = .5 * ss(1., .25, vQ.x) * day; c = vec3(.01, .02, .01); }
  else if (k > 1.5 && k < 2.5) {
    // threads of water that fall, wider apart towards the edges, and the light through them
    float t1 = texture(uMap, vec2(vQ.x * .9 + .2, vQ.y * .035 - uTime * .42)).a, t2 = texture(uMap, vec2(vQ.x * 2.3, vQ.y * .02 - uTime * .31)).g, e = 1. - abs(vQ.x);
    float s = .6 * t1 + .5 * t2;
    c = mix(vec3(.45, .95, 1.05), vec3(2.3, 2.45, 2.5), ss(.38, .72, s + .2 * vQ.w)) * light;
    a = ss(0., .22, e + .35 * (t1 - .5)) * mix(.6, .96, ss(.35, .65, s)) * ss(1.6, 5., d);
  } else {
    vec3 n = normalize(vN), t1 = normalize(cross(n, vec3(.31, .17, .93))), t2 = cross(n, t1);
    vec2 go = k < .5 ? vec2(0., uTime * 1.7) : vec2(uTime * .14, uTime * .1), st = k < .5 ? vec2(1. / 6., 1. / 15.) : vec2(1. / 9.);
    float w1 = texture(uMap, (vP - go) * st).g, w2 = texture(uMap, (vP - go * 1.6) * st * 2.7 + .3).a, tar = step(2.5, k);
    vec3 N = normalize(n + (t1 * (w1 - .5) + t2 * (w2 - .5)) * mix(.5, .16, tar));
    float fr = .05 + .95 * pow(sat(1. - max(dot(N, -rd), 0.)), 4.);
    vec3 body = tar > .5 ? vec3(.035, .026, .022) : mix(vec3(.05, .42, .40), vec3(.16, .72, .62), w1);
    c = body * light + vec3(1.35, 1.55, 1.35) * (fr * light * mix(1., .55, tar)) + SUNC * (3.5 * day * pow(max(dot(reflect(rd, N), uSun), 0.), 70.));
    float foam = k < .5 ? ss(.60, .74, .55 * w1 + .5 * w2 + .12 * abs(vQ.x)) * .7 : 0.;
    c = mix(c, vec3(1.9, 2.05, 2.) * light, foam);
    a = tar > .5 ? 1. : mix(.62, .97, max(sat(fr * 1.6), foam));
    if (k < .5) a *= ss(0., 3., vQ.y) * vQ.w; else a *= ss(1., .985, vQ.x);
  }
  if (a < .004) discard;
  fragColor = fin(throughAir(c, rd)); fragColor.a = sat(a);
}`;

const F32 = THREE.Float32BufferAttribute;
export function waterMaterial(U) {
  return worldMaterial({ vert: VERT, frag: FRAG, uniforms: { ...U }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
}
const geo = (P, N, Q, I) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new F32(P, 3)); g.setAttribute('normal', new F32(N, 3)); g.setAttribute('aQ', new F32(Q, 4)); g.setIndex(I); return g; };
// a disc R metres in radius, lying flat (its second and fourth numbers: where on it, in metres)
export function disc(kind, n = 36, R = 1) {
  const P = [0, 0, 0], N = [0, 1, 0], Q = [0, 0, kind, 0], I = [];
  for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, x = R * Math.cos(a), z = R * Math.sin(a); P.push(x, 0, z); N.push(0, 1, 0); Q.push(1, x, kind, z); I.push(0, 1 + (k + 1) % n, 1 + k); }
  return geo(P, N, Q, I);
}
// several of these pieces in one mesh, drawn in this order: [[geometry, matrix or null]]
export function together(list) {
  const P = [], N = [], Q = [], I = [], v = new THREE.Vector3();
  for (const [g, M] of list) {
    const p = g.attributes.position, n = g.attributes.normal, at = P.length / 3;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (M) v.applyMatrix4(M); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, i); if (M) v.transformDirection(M); N.push(v.x, v.y, v.z); }
    Q.push(...g.attributes.aQ.array); for (const k of g.index.array) I.push(at + k); g.dispose();
  }
  return geo(P, N, Q, I);
}
// a ribbon: rows of points across it. rows: [{ p: [x, y, z] of its left edge, q: of its right edge, n: its normal, al: metres along, h: 0..1 }]
export function ribbon(kind, rows, across = 1) {
  const P = [], N = [], Q = [], I = [], w = across + 1;
  rows.forEach((o, i) => {
    for (let k = 0; k <= across; k++) { const t = k / across; for (let j = 0; j < 3; j++) P.push(o.p[j] + (o.q[j] - o.p[j]) * t); N.push(...o.n); Q.push(t * 2 - 1, o.al, kind, o.h); }
    if (i) for (let k = 0; k < across; k++) { const a = (i - 1) * w + k, b = i * w + k; I.push(a, b, a + 1, a + 1, b, b + 1); }
  });
  return geo(P, N, Q, I);
}
// an upright beam, 1 m high and 1 m in radius
export function beam(n = 14) {
  const P = [], N = [], Q = [], I = [];
  for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; for (const y of [0, 1]) { P.push(Math.cos(a), y, Math.sin(a)); N.push(Math.cos(a), 0, Math.sin(a)); Q.push(0, 0, 5, y); } if (k) { const b = k * 2; I.push(b - 2, b, b - 1, b - 1, b, b + 1); } }
  return geo(P, N, Q, I);
}
