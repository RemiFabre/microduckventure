import * as THREE from 'three';
import { GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL } from './common.js';
import { riverPoint } from './rivers.js';

const LIP = 70, WS = 540, CH = 30, NU = 26, NS = 64, NF = 8, THROW = 7, CW = 32;
const sst = (a, b, x) => { x = Math.min(Math.max((x - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const rough = (u, s) => (hash(Math.round(u / 9), Math.round(s / 9)) - 0.5) * 3 + Math.sin(u * 0.031 + s * 0.017) * 2;

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
in vec3 aQ;   // rock: (u along the river, s across, 0 top / 1 face); water: (s / half width, t down the fall, 0)
uniform vec3 uAt, uX, uY, uZ;
out vec3 vWp; out vec3 vN; out vec3 vQ; out float vH;
void main() {
  vec3 c = uAt + uX * position.x + uY * position.y + uZ * position.z;
  vWp = c; vN = uX * normal.x + uY * normal.y + uZ * normal.z; vQ = aQ; vH = position.y;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * c, 1.);
}`;
const NOISE = /* glsl */`
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + 1.), f.x), f.y); }
uniform vec3 uY; uniform vec4 uSkyL;
in vec3 vWp; in vec3 vN; in vec3 vQ; in float vH;
`;
const ROCK = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}${NOISE}
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
  float u = vQ.x, s = vQ.y, up = dot(n, uY), g = vn(vec2(u, s) * .08) + .5 * vn(vec2(u, s) * .3);
  // warm layered stone, grass and blossom on its top, the river in its channel
  vec3 alb = mix(vec3(.62, .53, .52), vec3(.8, .72, .66), ss(.3, .7, fract(vH * .045 + .5 * g))) * (.76 + .32 * g);
  alb *= 1. - .3 * ss(CW + 20., CW, abs(s)) * vQ.z;   // (wet beside the falling water)
  float top = ss(.6, .8, up) * (1. - vQ.z);
  alb = mix(alb, mix(vec3(.86, .52, .64), vec3(.34, .56, .1), ss(.45, .75, g) * .7), top);   // (the meadow's pink and green)
  alb = mix(alb, vec3(1., .8, .3), top * ss(.78, .84, vn(vec2(u, s) * .12)) * .7);
  float w = top * ss(CH, CH - 5., abs(s)), sp = .2;
  if (w > 0.) {
    float fl = vn(vec2(u * .05 - uTime * 1.6, s * .25)) + .5 * vn(vec2(u * .13 - uTime * 3.1, s * .6));
    vec3 wc = mix(vec3(.05, .3, .4), vec3(.1, .46, .52), ss(CH - 4., 0., abs(s)));
    wc = mix(wc, vec3(.82, .88, .9), ss(1.15, 1.5, fl + ss(-60., 0., u) * .5 + ss(CH - 9., CH - 3., abs(s)) * .5));
    alb = mix(alb, wc, w); sp = mix(sp, .7, w);
  }
  float sh = nearShade(vWp) * ss(-.6, .2, dot(n, uSun)), ndl = sat(dot(n, uSun) * .62 + .38);
  vec3 c = alb * (SUNC * 1.5 * ndl * sh + uSkyL.rgb * (uSkyL.w * 1.9 * (.6 + .4 * up)) + vec3(.62, .58, .46) * (.42 * (.5 - .5 * up)) + vec3(.03, .035, .05));
  c += SUNC * sh * sp * pow(max(dot(n, normalize(uSun - rd)), 0.), 40.);
  fragColor = fin(throughAir(c, rd));
}`.replace(/CH/g, CH.toFixed(1)).replace(/CW/g, CW.toFixed(1));
const WATER = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}${NOISE}
void main() {
  float d = length(vWp); vec3 rd = vWp / max(d, 1e-3), s = vQ, n = normalize(vN);
  float t = s.y, fall = t * t * 14. + t * 9. - uTime * 5.;
  float k = vn(vec2(s.x * 9., fall)) * .65 + vn(vec2(s.x * 23., fall * 2.3)) * .35;
  float a = ss(1., .75, abs(s.x)) * ss(0., .04, t);
  a *= t < 1. ? .5 + .5 * ss(.3, .8, k) : (.35 + .65 * ss(.35, .75, vn(vec2(s.x * 6., t * 9. - uTime * .8)))) * ss(1.6, 1.05, t);
  vec3 alb = mix(vec3(.62, .86, .9), vec3(1.), ss(.4, .8, k) * .8 + ss(.8, 1.05, t) * .5);
  vec3 c = alb * (SUNC * 1.35 * (sat(dot(n, uSun)) * .3 + .7) + uSkyL.rgb * (uSkyL.w * 1.7) + vec3(.06));
  a *= .92 * ss(3., 18., d);   // (thin right in front of the camera, as the spray is: going over or under a fall, the duck stays in view)
  fragColor = vec4(min(throughAir(c, rd), vec3(40.)) * a, a);
}`;

function normalsOf(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const cx = P[c] - P[b], cy = P[c + 1] - P[b + 1], cz = P[c + 2] - P[b + 2], ax = P[a] - P[b], ay = P[a + 1] - P[b + 1], az = P[a + 2] - P[b + 2];
    const x = cy * az - cz * ay, y = cz * ax - cx * az, z = cx * ay - cy * ax;
    const a0 = N[a], a1 = N[a + 1], a2 = N[a + 2], b0 = N[b], b1 = N[b + 1], b2 = N[b + 2], c0 = N[c], c1 = N[c + 1], c2 = N[c + 2];
    N[a] = a0 + x; N[a + 1] = a1 + y; N[a + 2] = a2 + z;
    N[b] = b0 + x; N[b + 1] = b1 + y; N[b + 2] = b2 + z;
    N[c] = c0 + x; N[c + 1] = c1 + y; N[c + 2] = c2 + z;
  }
  for (let i = 0; i < N.length; i += 3) {
    const x = N[i], y = N[i + 1], z = N[i + 2], s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    N[i] = x * s; N[i + 1] = y * s; N[i + 2] = z * s;
  }
  return N;
}
export function createFalls(air, R, V, o) {
  const L = o.lake, q = {}, v = new THREE.Vector3();
  // the bank's height over the water rho2 = X^2 + Z^2 from the axis (the bowl's ball: surface.js), the same all round
  const bank = (r2) => Math.max(0, V.Dc - V.lake - Math.sqrt(Math.max(V.Rc * V.Rc - r2, 0)) + r2 / (2 * L));
  const LB = R.rim - R.lakeR - LIP, hR = bank(R.rim * R.rim) - 2, h0 = hR - 0.02 * LB, RR = (LB + WS) ** 2;
  // the cliff's line: a bay, its ends curving back up the bank to the rim, where the top meets the bank
  const front = (s) => -LB * Math.abs(s / WS) ** 1.7 + 6 * Math.sin(s * 0.06) * (1 - Math.abs(s / WS));
  const ht = (u, s) => h0 + (hR - h0) * Math.min(Math.max(-u / LB, 0), 1) - 1.4 * sst(CH, CH - 6, Math.abs(s)) + (Math.abs(s) > CH ? rough(u, s) * 0.6 * sst(CH, CH + 20, Math.abs(s)) : 0);
  const rock = { p: [], a: [], idx: [] }, water = { p: [], a: [], idx: [] }, F = [];
  // a grid of nu by ns cells into `to`: f(i, j) gives (u along, s across from the lip's middle, h over the water) and aQ
  const grid = (to, w, nu, ns, f) => {
    const k0 = to.p.length / 3, b = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= ns; j++) {
      const [u, s, h, A] = f(i, j), X = w.lip[0] + w.fx * u - w.fz * s, Z = w.lip[1] + w.fz * u + w.fx * s, k = 1 + h / L, x = X * k, z = Z * k;
      to.p.push(x, -(x * x + z * z) / (2 * L) + h, z); to.a.push(A[0], A[1], A[2]);   // (upright there: along the lake's radial)
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < ns; j++) { const k = k0 + i * (ns + 1) + j; to.idx.push(k, k + 1, k + ns + 1, k + 1, k + ns + 2, k + ns + 1); }
  };
  for (let r = 0; r < R.P.n; r++) {   // one waterfall where each river comes over the rim
    const at = (a) => { riverPoint(R, r, a, q); v.set(q.x, q.y, q.z).multiplyScalar(L).add(o.c).sub(o.dogO); return [v.dot(o.dx), v.dot(o.dz)]; };
    const lip = at(R.lakeR + LIP), back = at(R.lakeR + 500);
    let fx = lip[0] - back[0], fz = lip[1] - back[1]; const fl = Math.hypot(fx, fz); fx /= fl; fz /= fl;   // downstream
    const w = { lip, fx, fz };
    // the rock: its top from the rim to the lip, then its face straight down below the ground
    grid(rock, w, NU + NF, NS, (i, j) => {
      const s = (j / NS * 2 - 1) * WS, uf = front(s);
      if (i <= NU) { const u = -LB + (uf + LB) * (i / NU) ** 0.8; return [u, s, ht(u, s), [u, s, 0]]; }
      const k = (i - NU) / NF, top = ht(uf, s), u = uf + 4 * k * (1 - k) + rough(top * (1 - k), s) * 0.8 * k * (1 - k) * 4;
      return [u, s, top * (1 - k) - 14 * k, [u, s, 1]];
    });
    // the falling water, thrown out from the lip, and its foam spreading on the land below
    const hf = bank((lip[0] + fx * 30) ** 2 + (lip[1] + fz * 30) ** 2) + 0.6, hl = ht(front(0), 0) + 0.4, T = Math.sqrt(2 * (hl - hf) / 9.8);
    grid(water, w, 26, 12, (i, j) => {
      const t = i / 16, sn = j / 12 * 2 - 1, tt = Math.min(t, 1) * T, sw = CW * (1 + 0.35 * t + 1.2 * Math.max(t - 1, 0));
      const u = front(sn * CW) + 1.5 + THROW * tt + 70 * Math.max(t - 1, 0), h = t < 1 ? hl - 4.9 * tt * tt : hf;
      return [u, sn * sw, h, [sn, t, 0]];
    });
    F.push({ ...w, foot: new THREE.Vector3(lip[0] + fx * (THROW * T + 4), hf, lip[1] + fz * (THROW * T + 4)), fall: hl - hf });
  }
  const geo = (b) => {
    const g = new THREE.BufferGeometry(), pos = new THREE.Float32BufferAttribute(b.p, 3); g.setAttribute('position', pos); g.setAttribute('aQ', new THREE.Float32BufferAttribute(b.a, 3));
    g.setIndex(b.idx); g.setAttribute('normal', new THREE.BufferAttribute(normalsOf(pos.array, b.idx), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e12); return g;
  };
  const mat = (frag, extra) => worldMaterial({ vert: VERT, frag, uniforms: air, side: THREE.DoubleSide, ...extra });
  const group = new THREE.Group(); group.name = 'wampo waterfalls';
  const rm = new THREE.Mesh(geo(rock), mat(ROCK)), wm = new THREE.Mesh(geo(water), mat(WATER, { transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }));
  // (the falling water after the spray: it shows through it)
  wm.renderOrder = 5;
  for (const x of [rm, wm]) { x.frustumCulled = false; group.add(x); }
  const top = (X, Z, h) => {
    const k = 1 + Math.max(h, 0) / L; let y = -1e9;
    for (const w of F) {
      const dX = X / k - w.lip[0], dZ = Z / k - w.lip[1]; if (dX * dX + dZ * dZ > RR) continue;
      const u = dX * w.fx + dZ * w.fz, s = dZ * w.fx - dX * w.fz;
      if (Math.abs(s) <= WS && u >= -LB && u <= front(s)) y = Math.max(y, ht(u, s));
    }
    return y > 0 ? y : -1e9;
  };
  return { group, top, feet: F.map((w) => w.foot), all: F, lip: F[0].lip, way: [F[0].fx, F[0].fz], fall: F[0].fall };
}
