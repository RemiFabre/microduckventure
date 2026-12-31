import * as THREE from 'three';
import { G, GLSL_COMMON, worldMaterial } from '../../core/shaderlib.js';
import { OUT, SPACE_GLSL, KM } from './common.js';
import { duckStars, DUCK_OUTLINE } from './stars.js';

const VERT = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}
uniform float uIn;
in vec4 iA;   // start as seen from the camera, half width there (kind 2: a direction in the universe's sky)
in vec4 iB;   // end, half width there
in vec4 iC;   // colour, kind (0 comet, 1 pillar, 2 a line among the stars) + a random number
out vec2 vUv; flat out vec4 vC; flat out vec3 vK; out vec3 vD; flat out vec2 vIn;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  vec3 a = iA.xyz, b = iB.xyz; float wa = iA.w, wb = iB.w, k = 1.;
  if (iC.w >= 2.) {
    // among the stars: as far as can be drawn, a pixel and a half wide
    float D = uLim * .8, px = 3. * clamp(min(uRes.x, uRes.y) / 540., 1., 4.) * D / (projectionMatrix[1][1] * uRes.y);   // (as wide on any screen as on one 540 high)
    a = qrot(uFQ, a) * D; b = qrot(uFQ, b) * D; wa = px; wb = px;
  } else { float d = length(a); k = squeeze(d) / d; }
  vec3 p = mix(a, b, q.y), ax = b - a;
  vec3 wp = p + normalize(cross(ax, p) + vec3(1e-6)) * ((q.x * 2. - 1.) * mix(wa, wb, q.y));
  vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * (wp * k), 1.);
  // (the lines among the stars lie on the sky itself, like the stars: behind every world, however far)
  c.z = iC.w >= 2. ? c.w : min(c.z, c.w * .999999);
  gl_Position = c; vD = wp;
  // the eye inside a comet's tail (1) or out of it (0)
  float m = clamp(-dot(a, ax) / dot(ax, ax), 0., 1.), wm = mix(wa, wb, m);
  vIn = vec2(iC.w < 1. ? ss(1.3, .7, length(a + ax * m) / wm) * uIn : 0., wm);
  vUv = q; vC = iC; vK = vec3(length(ax) / max(wa, 1.) * 2., wb / max(wa, 1.) * 2., fract(iC.w));
}`;
const FRAG = /* glsl */`
${GLSL_COMMON}${SPACE_GLSL}${OUT}
in vec2 vUv; flat in vec4 vC; flat in vec3 vK; in vec3 vD; flat in vec2 vIn;
void main() {
  float u = clamp(vUv.x, 0., 1.) * 2. - 1., v = clamp(vUv.y, 0., 1.), I = 0.; vec3 col = vC.rgb;
  if (vC.w < 1.) {
    // comet: the head sits a little way in from the start of the quad; lengths below are in radii of the head
    const float v0 = .03;
    float s = max(v - v0, 0.) / (1. - v0), wl = mix(2., vK.y, v);
    vec4 n = texture(uMap, vec2(u * .3 + vK.z, s * 1.1 - uTime * .03 + vK.z * 3.));
    float far = step(200., vK.x), fd = mix(1., .4, far);   // a tail over 200 heads long leads somewhere: it stays bright to its end
    float hx = u * wl, hy = (v - v0) * vK.x, r2 = hx * hx + hy * hy;
    float head = exp(-r2 * 1.1) * 2.2 + exp(-r2 * 12.) * 18.;
    float dustT = exp(-u * u * 3.2) * (1. - u * u) * exp(-s * 2.7 * fd) * (.25 + 2.4 * n.b * n.r) * ss(v0 * .4, v0 * 3., v) * sqrt(2. / wl) * 2.2;
    float ionT = exp(-hx * hx * 1.6) * exp(-s * 1.5 * fd) * (.55 + .6 * n.a) * step(v0, v);
    col = col * (dustT + head) + vec3(.30, .58, 1.) * ionT * (1.1 + far);
    I = ss(1., .9, v);
    // from inside, the flat card fades out near the eye (its plane cut the sky in two with a hard edge)
    I *= mix(1., ss(.5, 7., length(vD) / vIn.y), vIn.x);
  } else if (vC.w < 2.) {
    // pillar: brightest at its foot, with light running up it
    I = exp(-u * u * 7.) * pow(max(1. - v, 0.), 1.6) * (.65 + .35 * sin(v * 36. - uTime * 3.)) * ss(0., .01, v);
    I += exp(-u * u * 90.) * (1. - v) * 2.5;
  } else {
    // hidden by the Earth, as the stars are (stars.js): the Earth's ball has no place in the depth buffer
    float R = uBall.x, H = uBall.y + R, dy = -dot(normalize(vD), uEarth.xyz);
    float vis = dy >= 0. ? 1. : ss(0., 16., H * sqrt(max(1. - dy * dy, 0.)) - R);
    I = (1. - u * u) * ss(0., .08, v) * ss(1., .92, v) * ss(.6, 1., uSp.z) * vis;
  }
  fragColor = vec4(min(col * I * uSp.w, vec3(30.)), 0.);
}`;

export function createGlow(ctx, U, L) {
  const ds = duckStars(L), NL = DUCK_OUTLINE.length, NR = 2, N0 = 4 + NL, N = N0 + NR;   // three comets, home's pillar, the duck's outline; then the comets that lead somewhere (space.labs.comets), drawn only while they are on
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(N * 12), 12); buf.setUsage(THREE.DynamicDrawUsage);
  const a = buf.array;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute('iA', new THREE.InterleavedBufferAttribute(buf, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(buf, 4, 4)); g.setAttribute('iC', new THREE.InterleavedBufferAttribute(buf, 4, 8));
  g.instanceCount = N0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  const uIn = { value: 0 };   // 1: a tail fades near an eye inside it (space.labs.comets)
  const mat = worldMaterial({ vert: VERT, frag: FRAG, uniforms: { ...U, uIn }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6;
  // the duck's outline, star to star (never changes)
  for (let i = 0; i < NL; i++) {
    const o = (4 + i) * 12, p = ds[DUCK_OUTLINE[i]], q = ds[DUCK_OUTLINE[(i + 1) % NL]];
    a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 4] = q.x; a[o + 5] = q.y; a[o + 6] = q.z;
    a[o + 8] = 0.10; a[o + 9] = 0.16; a[o + 10] = 0.30; a[o + 11] = 2.5;
  }
  // comets: slow ellipses high above; centre, two half axes, turns per second, phase, head radius, tail length, colour
  const S = G.uSun0.value;
  const comets = [
    { c: L.at(60, 300, -120), e1: L.at(260, 30, 60), e2: L.at(-40, 20, 200), w: 0.0045, ph: 0.6, hw: 3 * KM, len: 190 * KM, col: [0.9, 0.95, 1] },
    { c: L.at(-500, 520, 300), e1: L.at(300, -60, 500), e2: L.at(380, 120, -260), w: 0.0030, ph: 2.1, hw: 8 * KM, len: 520 * KM, col: [1, 0.9, 0.75] },
    { c: L.at(300, 800, -900), e1: L.at(-500, 100, 300), e2: L.at(200, -150, 500), w: 0.0022, ph: 4.4, hw: 11 * KM, len: 700 * KM, col: [0.8, 1, 0.95] },
    // Two that lead somewhere, so that surfing a comet is also a way to travel (one goes towards the black hole,
    // one to the Snowball by the ringed giant): a long thin tail laid along the way, from near home to
    // the head. from, to: the tail's end and the head; v: the ride's top speed (m/s; the boat's third gear is 216 km/s);
    // wide: the tail's half width at its end. The first starts 150 km beside the straight way to the hole, so that
    // nobody is caught who only flies there, and ends 2 of the hole's radii before the near rim of its disc, heading
    // for it: the ride throws the boat on, onto the disc.
    ...(() => {
      const h = L.hole.c.clone().normalize(), e = new THREE.Vector3().crossVectors(h, new THREE.Vector3(0, 1, 0)).normalize();
      const HO = L.hole, rim = HO.c.clone().addScaledVector(h.clone().multiplyScalar(-1).addScaledVector(HO.n, h.dot(HO.n)).normalize(), 4.2 * HO.rs);   // the disc's near side
      const f0 = h.clone().multiplyScalar(420 * KM).addScaledVector(e, 150 * KM), way = rim.clone().sub(f0).normalize();
      const hole = { from: f0, to: rim.clone().addScaledVector(way, -2 * HO.rs), v: 600 * KM, hw: 12 * KM, wide: 80 * KM, col: [0.85, 0.75, 1], name: 'the Black Hole' };
      // from beside the Ring Moon to the Snowball, by the ringed giant: ends 250 km short of it
      const sn = L.worlds.find((w) => w.id === 'snow').c, m = L.moon.c, g = sn.clone().sub(m).normalize(), f = new THREE.Vector3().crossVectors(g, new THREE.Vector3(0, 1, 0)).normalize();
      const giant = { from: m.clone().addScaledVector(g, 130 * KM).addScaledVector(f, 40 * KM), to: sn.clone().addScaledVector(g, -250 * KM).addScaledVector(f, 60 * KM), v: 270 * KM, hw: 5 * KM, wide: 50 * KM, col: [1, 0.85, 0.65], name: 'the Snowball' };
      return [hole, giant].map((c) => ({ ...c, len: c.from.distanceTo(c.to) }));
    })(),
  ];
  const p = new THREE.Vector3(), v = new THREE.Vector3(), d = new THREE.Vector3(), SU = new THREE.Vector3();
  // for the game (comet surfing, read only): each comet's head as seen from the camera (rel) and its tail's way
  // (dir), in the game's axes, filled by update; the head in the game = the camera's position + rel. n counts the updates
  const live = comets.map((c) => ({ rel: new THREE.Vector3(), dir: new THREE.Vector3(), len: c.len, hw: c.hw, col: c.col, wide: c.wide || c.len * 0.15, v: c.v || 0, name: c.name || '' })), routes = live.splice(3); live.n = 0;   // (live grows by the routes while they are on)
  // F: the frame, camU: the camera in the universe, camY: its height above the Earth's ground (0 hides the pillar)
  function update(time, F, camU, camY, beacon, cover, lab) {
    if (lab !== live.length > 3) { if (lab) live.push(...routes); else live.length = 3; g.instanceCount = lab ? N : N0; uIn.value = lab ? 1 : 0; }
    F.dirToUniverse(SU.copy(S));                             // the sun, in the universe's axes
    for (let i = 0; i < live.length; i++) {
      const c = comets[i], t = time * c.w + c.ph, o = (i < 3 ? i : N0 + i - 3) * 12, cs = Math.cos(t), sn = Math.sin(t);
      if (c.to) { p.copy(c.to).sub(camU); d.copy(c.from).sub(c.to).normalize(); }
      else {
        p.copy(c.c).addScaledVector(c.e1, cs).addScaledVector(c.e2, sn).sub(camU);
        v.set(0, 0, 0).addScaledVector(c.e1, -sn).addScaledVector(c.e2, cs).normalize();
        d.copy(SU).multiplyScalar(-1).addScaledVector(v, -0.35).normalize();         // away from the sun, trailing a little
      }
      F.dirToGame(p); F.dirToGame(d);                        // as seen from the camera, in the game's axes
      live[i].rel.copy(p); live[i].dir.copy(d);
      const back = c.len * 0.03 / 0.97;
      a[o] = p.x - d.x * back; a[o + 1] = p.y - d.y * back; a[o + 2] = p.z - d.z * back; a[o + 3] = c.hw * 2;
      a[o + 4] = p.x + d.x * c.len; a[o + 5] = p.y + d.y * c.len; a[o + 6] = p.z + d.z * c.len; a[o + 7] = live[i].wide;
      a[o + 8] = c.col[0] * 1.4; a[o + 9] = c.col[1] * 1.4; a[o + 10] = c.col[2] * 1.4; a[o + 11] = (0.1 + 0.27 * i) % 0.97;
    }
    // home's pillar, standing on the ball under the camera where home is (uHome: home from the camera, on the ground)
    const o = 36, h = U.uHome.value, R = U.uBall.value.x * 1000, dx = h.x, dz = h.z, d2 = dx * dx + dz * dz;
    const k = camY > 0 && d2 < R * R * 0.9 ? beacon * cover * h.w : 0, drop = k ? R - Math.sqrt(R * R - d2) : 0, len = 26 * KM;
    const nx = dx / R, nz = dz / R, ny = (R - drop) / R, y0 = -drop - camY;
    F.dirToGame(p.set(dx, y0, dz)); F.dirToGame(d.set(dx + nx * len, y0 + ny * len, dz + nz * len));
    a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 3] = 0.9 * KM;
    a[o + 4] = d.x; a[o + 5] = d.y; a[o + 6] = d.z; a[o + 7] = 0.25 * KM;
    a[o + 8] = 0.5 * k; a[o + 9] = 1.0 * k; a[o + 10] = 0.42 * k; a[o + 11] = 1.5;
    buf.needsUpdate = true; live.n++;
  }
  return { mesh, update, get tris() { return g.instanceCount * 2; }, comets: live };
}
