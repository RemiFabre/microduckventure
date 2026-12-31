// ============================================================================
// Ski Run: the piste. A straight run down the mountain under the highest snowy summit, cut smooth into the ground:
// the same shape on the CPU (collisions, the skis) and on the GPU (the terrain's vertex shader, its colour).
//
// The course's frame: s metres down the run from the start gate (0) to the end of the run-out, t metres to the right of
// its middle line. Its height: gentle at the start, steepest in the middle, gentle again at the bottom, then flat (the
// run-out after the finish); flat above the start gate too, where the hut and the skis are.
// Within W of the middle line the ground is the piste's; from W to W + WB it blends back into the mountain.
// No imports: terrain.js and biome.js read it.
// ============================================================================

export const COURSE = {
  ax: 6612, az: 25068.2,          // the start gate's middle (found once with the terrain as it is: under the summit)
  ux: 0.965926, uz: -0.258819,    // down the run
  L: 700, top: 341.4, drop: 123.1, // the length of the slope, the height at the start, how far it goes down
  k: 0.6,                          // how much steeper the middle is than the ends (0: one even slope)
  W: 26, WB: 28,                   // half the piste's width, then the blend back into the mountain
  before: 45, after: 90,           // flat ground above the start gate (the hut, the skis) and below the slope (run-out)
};
const C = COURSE, rx = -C.uz, rz = C.ux, TAU = Math.PI * 2;
const ss = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const dss = (a, b, x) => { x = (x - a) / (b - a); return x <= 0 || x >= 1 ? 0 : 6 * x * (1 - x) / (b - a); };

// the course's frame of a point of the ground
export function toCourse(x, z, o = [0, 0]) { const dx = x - C.ax, dz = z - C.az; o[0] = dx * C.ux + dz * C.uz; o[1] = dx * rx + dz * rz; return o; }
export function fromCourse(s, t, o = [0, 0]) { o[0] = C.ax + C.ux * s + rx * t; o[1] = C.az + C.uz * s + rz * t; return o; }
// the piste's height at s, and its slope (metres down per metre along the run, >= 0)
export function pisteH(s) { const x = s <= 0 ? 0 : s >= C.L ? 1 : s / C.L; return C.top - C.drop * (x - C.k * Math.sin(TAU * x) / TAU); }
export function pisteSlope(s) { if (s <= 0 || s >= C.L) return 0; return C.drop / C.L * (1 - C.k * Math.cos(TAU * s / C.L)); }
// how much of the ground is the piste's (0..1) and its slopes along s and t
function share(s, t) {
  const a = Math.abs(t), kt = 1 - ss(C.W, C.W + C.WB, a), ks = ss(-C.before - 30, -C.before, s) * (1 - ss(C.L + C.after, C.L + C.after + 30, s));
  return [kt * ks, kt * (dss(-C.before - 30, -C.before, s) * (1 - ss(C.L + C.after, C.L + C.after + 30, s)) - ss(-C.before - 30, -C.before, s) * dss(C.L + C.after, C.L + C.after + 30, s)), -dss(C.W, C.W + C.WB, a) * Math.sign(t) * ks];
}
const near = (s, t) => s > -C.before - 30 && s < C.L + C.after + 30 && Math.abs(t) < C.W + C.WB;
const ct = [0, 0];
// blends the terrain's O (height, d/dx, d/dz, ...) towards the piste: called by terrain.js after the pit
export function skiCut(x, z, O) {
  toCourse(x, z, ct); const s = ct[0], t = ct[1];
  if (!near(s, t)) return O[0];
  const [k, ks, kt] = share(s, t); if (k <= 0) return O[0];
  const hp = pisteH(s), d = hp - O[0], gs = -pisteSlope(s);
  // gradient of the piste: gs along u; of k: ks along u, kt along r
  const gx = gs * C.ux, gz = gs * C.uz, kx = ks * C.ux + kt * rx, kz = ks * C.uz + kt * rz;
  O[1] += (gx - O[1]) * k + d * kx; O[2] += (gz - O[2]) * k + d * kz;
  O[0] += d * k;
  return O[0];
}
// the game's own things (boulders, firs, houses) stay off the piste and its edges (land/index.js asks)
export function skiKeepOff(x, z) { toCourse(x, z, ct); return ct[0] > -C.before - 25 && ct[0] < C.L + C.after + 20 && Math.abs(ct[1]) < C.W + 8; }
const f = (v) => { const s = String(+v.toFixed(6)); return s.includes('.') || s.includes('e') ? s : s + '.'; };
// the same in GLSL (needs ss_ and dss_ from the terrain's own GLSL)
export const SKI_TERRAIN_GLSL = /* glsl */`
void skiCut(vec2 pw, inout TerrainOut o) {
  vec2 dp = pw - vec2(${f(C.ax)}, ${f(C.az)});
  float s = dot(dp, vec2(${f(C.ux)}, ${f(C.uz)})), t = dot(dp, vec2(${f(rx)}, ${f(rz)})), a = abs(t);
  if (s < ${f(-C.before - 30)} || s > ${f(C.L + C.after + 30)} || a > ${f(C.W + C.WB)}) return;
  float b0 = ss_(${f(-C.before - 30)}, ${f(-C.before)}, s), b1 = 1. - ss_(${f(C.L + C.after)}, ${f(C.L + C.after + 30)}, s);
  float kt = 1. - ss_(${f(C.W)}, ${f(C.W + C.WB)}, a), k = kt * b0 * b1;
  if (k <= 0.) return;
  float ks = kt * (dss_(${f(-C.before - 30)}, ${f(-C.before)}, s) * b1 - b0 * dss_(${f(C.L + C.after)}, ${f(C.L + C.after + 30)}, s));
  float kr = -dss_(${f(C.W)}, ${f(C.W + C.WB)}, a) * sign(t) * b0 * b1;
  float x = clamp(s / ${f(C.L)}, 0., 1.);
  float hp = ${f(C.top)} - ${f(C.drop)} * (x - ${f(C.k)} * sin(${f(TAU)} * x) / ${f(TAU)});
  float gs = (s <= 0. || s >= ${f(C.L)}) ? 0. : -${f(C.drop / C.L)} * (1. - ${f(C.k)} * cos(${f(TAU)} * x));
  vec2 u = vec2(${f(C.ux)}, ${f(C.uz)}), r = vec2(${f(rx)}, ${f(rz)});
  float d = hp - o.h;
  o.g += (gs * u - o.g) * k + d * (ks * u + kr * r);
  o.h += d * k;
}
`;
// the piste's snow in the land's colour (biome.js): groomed corduroy down the run (blue in its grooves), darker
// untouched snow along both edges, then the mountain
export const SKI_COLOUR_GLSL = /* glsl */`
vec3 skiSnow(vec3 c, vec3 p) {
  vec2 dp = p.xz - vec2(${f(C.ax)}, ${f(C.az)});
  float s = dot(dp, vec2(${f(C.ux)}, ${f(C.uz)})), t = dot(dp, vec2(${f(-C.uz)}, ${f(C.ux)})), a = abs(t);
  if (s < ${f(-C.before - 30)} || s > ${f(C.L + C.after + 30)} || a > ${f(C.W + 14.)}) return c;
  float k = (1. - smoothstep(${f(C.W + 4.)}, ${f(C.W + 14.)}, a)) * smoothstep(${f(-C.before - 30)}, ${f(-C.before)}, s) * (1. - smoothstep(${f(C.L + C.after)}, ${f(C.L + C.after + 30)}, s));
  float g = abs(fract(t * .7) - .5) * 2.;
  float groove = smoothstep(.55, .95, g);
  vec3 snow = mix(vec3(.70, .76, .88), vec3(.42, .53, .78), groove * .6);
  snow *= .96 + .04 * sin(s * .9 + t * .3);
  float rough = smoothstep(${f(C.W - 4.)}, ${f(C.W + 1.)}, a);
  snow = mix(snow, vec3(.55, .61, .74), rough);
  return mix(c, snow, k);
}
`;
