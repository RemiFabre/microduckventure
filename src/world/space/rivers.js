const TAU = Math.PI * 2;
export const RIVERS = 5;
const HALF = 24, POOL = 75;      // half the width of a river; the radius of the round pool it ends in
const mod = (a, n) => a - n * Math.floor(a / n);
const sstep = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const phase = (i) => 2.4 * i + 0.7;
// Ember's numbers (n rivers; their pools re0 + re1 sin(2 i) out; bends b1 sin(f1 ra) + b2 sin(f2 ra); half width; pool;
// widen: more width near the lake; taper: the bends grow from the lake's edge to this far out (0: none); pass: how far
// from `pass` the first one runs). Lake Wampo's water rivers have their own (WATER): planet-wide, so there `ra` is
// the distance along the ground from the lake's axis (it reaches 150 km on the far side) and rho the radius of the
// circle of latitude round the axis.
const EMBER = { n: RIVERS, re0: 13000, re1: 1200, b1: 150, f1: 0.0037, b2: 25, f2: 0.0103, half: HALF, pool: POOL, widen: 0, taper: 0, pass: 70 };
// trib: each river has a smaller one that joins it tj0 + tj1 sin(3 i + 1) out and fans out towards the next one, to half
// the way between them tf metres further, its spring tr0 (+ up to 17 %) beyond the join
export const WATER = { n: 7, re0: 131000, re1: 12000, b1: 1700, f1: 0.00033, b2: 220, f2: 0.0018, half: 22, pool: 170, widen: 26, taper: 3800, pass: 200, water: true,
  trib: 1, tj0: 30000, tj1: 6000, tf: 34000, tr0: 68000 };
const reachOf = (i, P = EMBER) => P.re0 + P.re1 * Math.sin(2 * i);     // how far from the axis that pool lies
const bends = (ra, i, P = EMBER, tp = 1) => (P.b1 * Math.sin(ra * P.f1 + phase(i)) + P.b2 * Math.sin(ra * P.f2 + 1.7 * phase(i))) * tp;

// V: the volcano (surface.js), r: the world's radius, lakeR: its lake's radius, pass: a unit direction from the world's
// centre: the first river runs P.pass metres beside it (Ember: the place where the duck comes down from home)
export function rivers(V, r, lakeR, pass, P = EMBER) {
  // E, N: the two directions across the axis, as bodies.js gives them to the shader (uVolE, cross(uVolM, uVolE))
  let ex = V.my * 0.93 - V.mz * 0.2, ey = V.mz * 0.3 - V.mx * 0.93, ez = V.mx * 0.2 - V.my * 0.3; const l = 1 / Math.hypot(ex, ey, ez); ex *= l; ey *= l; ez *= l;
  const nx = V.my * ez - V.mz * ey, ny = V.mz * ex - V.mx * ez, nz = V.mx * ey - V.my * ex;
  const x = r * (pass.x * ex + pass.y * ey + pass.z * ez), y = r * (pass.x * nx + pass.y * ny + pass.z * nz), ra = Math.hypot(x, y);
  // the rim: where the mound's ball and the bowl's cross
  const z = (V.Dc * V.Dc - V.Dm * V.Dm - V.Rc * V.Rc + V.Rm * V.Rm) / (2 * (V.Dc - V.Dm)), rim = Math.sqrt(V.Rm * V.Rm - (z - V.Dm) * (z - V.Dm));
  const R = { on: !!P.water, water: !!P.water, P, ends: new Float32Array(16), u: null, rim, r, lakeR, mx: V.mx, my: V.my, mz: V.mz, ex, ey, ez, nx, ny, nz, th0: 0 };
  // u: x = on (1: lava, 2: water) or off (0), y = the first river's angle, z = the lake's radius, w = the rim's (the shader's uRiv)
  R.th0 = Math.atan2(y, x) - (bends(ra, 0, P, taper(R, ra)) + P.pass) / ra;
  return R;
}
const taper = (R, a) => (R.P.taper ? sstep(R.lakeR + 200, R.lakeR + R.P.taper, a) : 1);
// the same numbers for the shader: uRivN = (n, re0, re1, half), uRivB = (b1, f1, b2, f2), uRivW = (widen, pool, taper,
// how far from its spoke a river can reach), uRivE = where each one ends in Lake Wampo's ponds (metres from the axis)
export function riverUniforms(R, V4) {
  const P = R ? R.P : EMBER;
  return { uRivN: { value: new V4(R ? P.n : 0, P.re0, P.re1, P.half) }, uRivB: { value: new V4(P.b1, P.f1, P.b2, P.f2) },
    uRivW: { value: new V4(P.widen, P.pool, P.taper, P.b1 + P.b2 + P.half + P.widen + 52) }, uRivE: { value: R ? R.ends.subarray(0, 8) : new Float32Array(8) },
    uRivT: { value: new V4(P.trib ? P.tj0 : 0, P.tj1 || 0, P.tf || 1, P.tr0 || 0) } };
}
// How far the point is from the nearest river's water (below 0: in it), in metres. th: its angle round the axis, ra: its
// distance from the axis (along the ground on Lake Wampo), rho: the radius of its circle round the axis (Ember: ra).
// out (optional): i (which river), ra, d (metres across, from its middle line, signed), w (half its width there)
function core(R, th, ra, rho, out) {
  const P = R.P, N = P.n, u = (th - R.th0) * (N / TAU), k = Math.floor(u + 0.5), i = mod(k, N), tp = taper(R, ra);
  const ph = phase(i), q1 = ra * P.f1 + ph, q2 = ra * P.f2 + 1.7 * ph;
  const s = rho * (u - k) * (TAU / N) - (P.b1 * Math.sin(q1) + P.b2 * Math.sin(q2)) * tp, e = ra - reachOf(i, P);
  const g = (P.b1 * P.f1 * Math.cos(q1) + P.b2 * P.f2 * Math.cos(q2)) * tp;
  const d = s / Math.sqrt(1 + g * g), w = P.half + 5 * Math.sin(ra / 230 + ph) + 22 * Math.exp(-Math.max(ra - R.lakeR, 0) / 110) + P.widen * Math.max(0, 1 - ra / reachOf(i, P));
  let best = Math.min(e < 0 ? Math.abs(d) - w : 1e9, Math.hypot(e, s) - P.pool), bi = i, bd = d, bw = w;
  if (P.trib) for (let c = k - 1; c <= k; c++) {   // the tributaries of this river and of the one before it
    const j = mod(c, N); if (ra < tjoin(j, P)) continue;
    tribLine(R, j, ra, rho, TL); const st = rho * (u - c) * (TAU / N) - TL.s, dt = st / Math.sqrt(1 + TL.g * TL.g), et = ra - TL.sp;
    const wt = 0.7 * P.half + 4 * Math.sin(ra / 190 + phase(j)) + 0.5 * P.widen * Math.max(0, 1 - ra / TL.sp), dd = Math.min(et < 0 ? Math.abs(dt) - wt : 1e9, Math.hypot(et, st) - 0.6 * P.pool);
    if (dd < best) { best = dd; bi = j + N; bd = dt; bw = wt; }
  }
  if (out) { out.i = bi; out.ra = ra; out.d = bd; out.w = bw; }
  return best;
}
// a tributary of river j: where it joins it; at ra, metres across from river j's spoke to its middle line (s), its lean
// (g), its spring (sp, metres from the axis)
const tjoin = (j, P) => P.tj0 + P.tj1 * Math.sin(3 * j + 1), TL = {};
function tribLine(R, j, ra, rho, o) {
  const P = R.P, a = tjoin(j, P), J = sstep(a, a + 6000, ra), x = Math.min(Math.max((ra - a) / P.tf, 0), 1), fan = 0.5 * x * x * (3 - 2 * x), sw = rho * TAU / P.n;
  const ph = phase(j), pt = ph + 2.9, tp = taper(R, ra);
  const bm = (P.b1 * Math.sin(ra * P.f1 + ph) + P.b2 * Math.sin(ra * P.f2 + 1.7 * ph)) * tp, bt = P.b1 * Math.sin(ra * P.f1 + pt) + P.b2 * Math.sin(ra * P.f2 + 1.7 * pt);
  const gm = (P.b1 * P.f1 * Math.cos(ra * P.f1 + ph) + P.b2 * P.f2 * Math.cos(ra * P.f2 + 1.7 * ph)) * tp, gt = P.b1 * P.f1 * Math.cos(ra * P.f1 + pt) + P.b2 * P.f2 * Math.cos(ra * P.f2 + 1.7 * pt);
  o.s = fan * sw + bm + (bt - bm) * J; o.g = gm + (gt - gm) * J + 3 * x * (1 - x) / P.tf * sw; o.sp = a + P.tr0 * (1 + 0.17 * Math.sin(2.7 * j + 0.4)); return o;
}
// Ember: (x, y) metres across the axis
export function riverAt(R, x, y, out) { const ra = Math.hypot(x, y); return core(R, Math.atan2(y, x), ra, ra, out); }
// Lake Wampo: the unit direction (x, y, z) from the world's centre
const WO = {};
export function waterAt(R, x, y, z, out = WO) {
  const px = x * R.ex + y * R.ey + z * R.ez, py = x * R.nx + y * R.ny + z * R.nz, rho = Math.hypot(px, py);
  return core(R, Math.atan2(py, px), R.r * Math.atan2(rho, x * R.mx + y * R.my + z * R.mz), R.r * rho, out);
}
// the point of river i's middle line that is ra metres from the axis: fills out.x, out.y (Ember: metres across the axis;
// Lake Wampo: out.z too, the unit direction from the world's centre)
export function riverPoint(R, i, ra, out) {
  const P = R.P, a0 = R.th0 + i * TAU / P.n;
  if (!R.water) { const a = a0 + bends(ra, i) / ra; out.x = Math.cos(a) * ra; out.y = Math.sin(a) * ra; return out; }
  const al = ra / R.r, rho = R.r * Math.sin(al), a = i < P.n ? a0 + bends(ra, i, P, taper(R, ra)) / Math.max(rho, 1) : R.th0 + (i - P.n) * TAU / P.n + tribLine(R, i - P.n, ra, rho, TL).s / Math.max(rho, 1), c = Math.cos(a) * Math.sin(al), s = Math.sin(a) * Math.sin(al), h = Math.cos(al);
  out.x = R.mx * h + R.ex * c + R.nx * s; out.y = R.my * h + R.ey * c + R.ny * s; out.z = R.mz * h + R.ez * c + R.nz * s; return out;
}
export const riverReach = reachOf;
// does a round thing (its middle in the unit direction x, y, z, `rad` metres in radius) touch a river?
export function onRiver(R, x, y, z, rad) {
  if (R.water) return waterAt(R, x, y, z) < rad + 6;
  if (!R.on || x * R.mx + y * R.my + z * R.mz < 0.99) return false;
  return riverAt(R, R.r * (x * R.ex + y * R.ey + z * R.ez), R.r * (x * R.nx + y * R.ny + z * R.nz)) < rad;
}

export const RIVER_GLSL = /* glsl */`
uniform vec3 uVolM, uVolE;   // a volcano's axis and a direction across it
uniform vec4 uRiv;           // rivers: x = 1 lava, 2 water (0: none), y = the first one's angle, z = the lake's radius, w = the radius of the bowl's rim, where they rise
uniform vec4 uRivN, uRivB, uRivW, uRivT; uniform float uRivE[8];   // their numbers (rivers.js, riverUniforms)
// x = metres to the nearest river (below 0: in it), y = metres across from its middle line, z = half its width, w = its number.
// th: the angle of the place round the axis, ra: its distance from it (along the ground on Lake Wampo), rho: the radius of
// its circle round the axis. far: beyond that many metres from the river the answer is not needed, only that it is more:
// the sines are worked out near a river only (a bend leans by up to 1.4)
vec4 riverAt(float th, float ra, float rho, float far) {
  float u = (th - uRiv.y) * uRivN.x / TAU, k = floor(u + .5), s = rho * (u - k) * TAU / uRivN.x, lim = uRivW.w + 1.4 * far;
  float tp = uRivW.z > 0. ? ss(uRiv.z + 200., uRiv.z + uRivW.z, ra) : 1.;
  vec4 o = vec4(1e9, 0., 1., 0.);
  if (abs(s) < lim) {
    float i = mod(k, uRivN.x), ph = 2.4 * i + .7;
    float q1 = ra * uRivB.y + ph, q2 = ra * uRivB.w + 1.7 * ph; s -= (uRivB.x * sin(q1) + uRivB.z * sin(q2)) * tp;
    float re = uRivN.y + uRivN.z * sin(2. * i), e = ra - re, g = (uRivB.x * uRivB.y * cos(q1) + uRivB.z * uRivB.w * cos(q2)) * tp;
    float d = s / sqrt(1. + g * g), w = uRivN.w + 5. * sin(ra / 230. + ph) + 22. * exp(-max(ra - uRiv.z, 0.) / 110.) + uRivW.x * max(0., 1. - ra / re);
    o = vec4(min(e < 0. ? abs(d) - w : 1e9, length(vec2(e, s)) - uRivW.y), d, w, i);
  }
  // the tributaries (uRivT: where they join, their spread, how far they fan out, their springs beyond the join)
  if (uRivT.x > 0.) for (int c = 0; c < 2; c++) {
    float kc = k - float(c), j = mod(kc, uRivN.x), a0 = uRivT.x + uRivT.y * sin(3. * j + 1.);
    float sw = rho * TAU / uRivN.x, x = sat((ra - a0) / uRivT.z), fan = .5 * x * x * (3. - 2. * x), sc = rho * (u - kc) * TAU / uRivN.x;
    if (ra < a0 || abs(sc - fan * sw) > lim) continue;
    float pj = 2.4 * j + .7, pt = pj + 2.9, J = ss(a0, a0 + 6000., ra);
    float bm = (uRivB.x * sin(ra * uRivB.y + pj) + uRivB.z * sin(ra * uRivB.w + 1.7 * pj)) * tp, bt = uRivB.x * sin(ra * uRivB.y + pt) + uRivB.z * sin(ra * uRivB.w + 1.7 * pt);
    float gm = (uRivB.x * uRivB.y * cos(ra * uRivB.y + pj) + uRivB.z * uRivB.w * cos(ra * uRivB.w + 1.7 * pj)) * tp, gt = uRivB.x * uRivB.y * cos(ra * uRivB.y + pt) + uRivB.z * uRivB.w * cos(ra * uRivB.w + 1.7 * pt);
    float st = sc - fan * sw - mix(bm, bt, J), gg = mix(gm, gt, J) + 3. * x * (1. - x) / uRivT.z * sw, dt = st / sqrt(1. + gg * gg);
    float sp = a0 + uRivT.w * (1. + .17 * sin(2.7 * j + .4)), et = ra - sp, wt = .7 * uRivN.w + 4. * sin(ra / 190. + pj) + .5 * uRivW.x * max(0., 1. - ra / sp);
    float dd = min(et < 0. ? abs(dt) - wt : 1e9, length(vec2(et, st)) - .6 * uRivW.y);
    if (dd < o.x) o = vec4(dd, dt, wt, j + uRivN.x);
  }
  return o;
}
// does a round thing on the ground (its middle in direction m, rad metres in radius) touch one? (lava only: Lake Wampo has no hollows)
bool onRiver(vec3 m, float rad, float r) {
  if (uRiv.x < .5 || uRiv.x > 1.5 || dot(m, uVolM) < .99) return false;
  vec2 p = r * vec2(dot(m, uVolE), dot(m, cross(uVolM, uVolE)));
  return riverAt(atan(p.y, p.x), length(p), length(p), rad).x < rad;
}
`;

export function createLava(wd, F, V3, TO) {
  const R = wd.lat.riv, v = new V3();
  function dist(x, z, y) {
    if (!R.on) return 1e9;
    const cg = wd.cg; F.dirToUniverse(v.set(x - cg.x, y - cg.y, z - cg.z));
    if (v.x * R.mx + v.y * R.my + v.z * R.mz < 0.9 * R.r) return 1e9;
    const px = v.x * R.ex + v.y * R.ey + v.z * R.ez, py = v.x * R.nx + v.y * R.ny + v.z * R.nz;
    return Math.min(riverAt(R, px, py), Math.hypot(px, py) - R.lakeR);
  }
  return {
    lava(x, z) { const y = wd.ground(x, z); return dist(x, z, y) < 0 ? y : null; },
    lavaEdge(x, z, out) {
      const y = wd.ground(x, z); out.y = y; out.sx = TO[1]; out.sz = TO[2];
      const d = out.d = dist(x, z, y), gx = dist(x + 0.5, z, y + 0.5 * out.sx) - d, gz = dist(x, z + 0.5, y + 0.5 * out.sz) - d, l = Math.hypot(gx, gz);
      out.nx = l > 1e-6 ? gx / l : 0; out.nz = l > 1e-6 ? gz / l : 0; return out;
    },
  };
}
// Places along the rivers for the game's rings and jumps, from the pool up to the rim, in the universe's coordinates:
// { river, kind, u (on the lava), dir (unit, up the river), n (which one of its row) }. Rings come in rows of 9,
// 26 m apart, one row every 1,500 m; between two rows, a jump (on the plain only: the volcano's side is too steep). `at(n)`: the ground's radius along a unit direction.
export function riverSpots(wd, V3, at) {
  const R = wd.lat.riv, out = [], q = {}, was = R.on; R.on = true;   // (their beds are smooth when they are there)
  const put = (i, ra) => {
    riverPoint(R, i, ra, q); const h = Math.sqrt(R.r * R.r - ra * ra);
    const n = new V3(R.ex * q.x + R.nx * q.y + R.mx * h, R.ey * q.x + R.ny * q.y + R.my * h, R.ez * q.x + R.nz * q.y + R.mz * h).normalize();
    // (on the volcano the ground is higher: the same distance from the axis is a little less of an angle)
    const k = at(n) / R.r; if (k !== 1) { const m = Math.sqrt(k * k * R.r * R.r - ra * ra); n.set(R.ex * q.x + R.nx * q.y + R.mx * m, R.ey * q.x + R.ny * q.y + R.my * m, R.ez * q.x + R.nz * q.y + R.mz * m).normalize(); }
    return n.multiplyScalar(at(n)).add(wd.c);
  };
  const add = (i, ra, kind, n) => { const u = put(i, ra); out.push({ river: i, kind, n, u, dir: put(i, ra - 2).sub(u).normalize() }); };
  for (let i = 0; i < RIVERS; i++) for (let ra = reachOf(i) - 300, row = 0; ra > 2200; ra -= 1500, row++) {
    for (let n = 0, a = ra; n < 9; n++) { add(i, a, 'ring', n); const p = put(i, a), s = p.distanceTo(put(i, a - 1)); a -= 26 / s; }
    if (ra - 850 > 6200) add(i, ra - 850, 'jump', row);
  }
  R.on = was; return out;
}

// ---------------------------------------------------------------- Lake Wampo: the current under the duck
// wd: { r, lat, cg, ground }, F: the frame. flow(x, z, out), in the game's coordinates: fills out (level, m/s) and returns
// the speed: 0 out of the rivers; 8 m/s down the middle of one, 16 down a cascade, less towards the banks (a step out
// is always easy); past its end it carries on 200 m into the pond, fading.
export function createFlow(wd, F, V3) {
  const R = wd.lat.riv, v = new V3(), a = {}, b = {}, o = {};
  return function flow(x, z, out) {
    out.set(0, 0, 0);
    const cg = wd.cg; F.dirToUniverse(v.set(x - cg.x, wd.ground(x, z) - cg.y, z - cg.z)).normalize();
    const d = waterAt(R, v.x, v.y, v.z, o), end = R.ends[o.i]; if (d > 0 || o.ra < end - 200) return 0;
    const fall = sstep(R.lakeR - 30, R.lakeR + 90, o.ra) * sstep(R.rim + 90, R.rim - 30, o.ra);
    const sp = (8 + 8 * fall) * sstep(0, -0.4 * o.w, d) * sstep(end - 200, end, o.ra); if (sp <= 0) return 0;
    riverPoint(R, o.i, o.ra, a); riverPoint(R, o.i, Math.max(o.ra - 10, 0), b);
    F.dirToGame(v.set(b.x - a.x, b.y - a.y, b.z - a.z)); const l = Math.hypot(v.x, v.z); if (l < 1e-12) return 0;
    out.set(v.x / l * sp, 0, v.z / l * sp); return sp;
  };
}
